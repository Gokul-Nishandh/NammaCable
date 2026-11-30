alter table public.whatsapp_settings add column automatic_receipts boolean not null default false;
grant insert (automatic_receipts), update (automatic_receipts) on public.whatsapp_settings to authenticated;

create table public.whatsapp_account_health (
  owner_id uuid primary key references public.whatsapp_accounts(owner_id),
  state text not null check (state in ('reachable','unauthorized','unavailable')),
  checked_at timestamptz not null default clock_timestamp()
);
alter table public.whatsapp_account_health enable row level security;
revoke all on public.whatsapp_account_health from public,anon,authenticated;
grant select on public.whatsapp_account_health to authenticated;
create policy read_own_whatsapp_health on public.whatsapp_account_health for select to authenticated
  using (owner_id = (select auth.uid()));

create table automation.message_attempts (
  job_id uuid not null references automation.jobs(id),
  attempt integer not null,
  state text not null,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (job_id,attempt)
);

create function automation.capture_message_attempt()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from automation.jobs where id = new.job_id and kind = 'whatsapp_delivery') then
    insert into automation.message_attempts (job_id,attempt,state)
    values (new.job_id,new.attempt,new.event)
    on conflict (job_id,attempt) do update set state = excluded.state,updated_at = excluded.updated_at;
  end if;
  return new;
end;
$$;
create trigger capture_message_attempt after insert on automation.job_execution_logs
for each row execute function automation.capture_message_attempt();

create function public.record_whatsapp_health(p_phone_id text,p_state text)
returns void language sql security definer set search_path = '' as $$
  insert into public.whatsapp_account_health (owner_id,state)
  select owner_id,p_state from public.whatsapp_accounts where phone_number_id = p_phone_id
  on conflict (owner_id) do update set state = excluded.state,checked_at = excluded.checked_at;
$$;

create function automation.queue_payment_receipt()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_contact record;
  v_campaign uuid;
  v_delivery uuid;
begin
  select c.customer_id,c.phone_e164,t.id as template_id into v_contact
  from public.payments p
  join public.whatsapp_contacts c on (c.owner_id,c.customer_id) = (p.owner_id,p.customer_id)
  join public.whatsapp_accounts account on account.owner_id = c.owner_id and account.enabled
  join public.whatsapp_settings settings on settings.owner_id = c.owner_id and settings.automatic_receipts
    and settings.monthly_budget_paise > 0
  left join public.whatsapp_preferences pref on (pref.owner_id,pref.customer_id) = (c.owner_id,c.customer_id)
  join public.whatsapp_templates t on t.owner_id = c.owner_id and t.approved and t.kind = 'receipt'
    and t.locale = c.messaging_locale
  where p.owner_id = new.owner_id and p.id = new.payment_id and coalesce(pref.receipts,true)
  order by t.id limit 1;
  if not found then return new; end if;

  insert into public.whatsapp_campaigns (owner_id,template_id,customer_id,receipt_id,state)
    values (new.owner_id,v_contact.template_id,v_contact.customer_id,new.id,'confirmed') returning id into v_campaign;
  insert into public.whatsapp_deliveries (owner_id,campaign_id,customer_id,destination)
    values (new.owner_id,v_campaign,v_contact.customer_id,v_contact.phone_e164) returning id into v_delivery;
  insert into automation.jobs (owner_id,kind,deduplication_key,payload)
    values (new.owner_id,'whatsapp_delivery',v_delivery::text,jsonb_build_object('delivery_id',v_delivery));
  return new;
end;
$$;
create trigger enqueue_payment_receipt after insert on public.receipts
for each row execute function automation.queue_payment_receipt();

create table automation.whatsapp_opt_out_events (
  phone_number_id text not null references public.whatsapp_accounts(phone_number_id),
  provider_message_id text not null,
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (phone_number_id,provider_message_id)
);

create function public.record_whatsapp_opt_out(p_phone_id text,p_message_id text,p_sender_digits text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid;
  v_number text := '+' || p_sender_digits;
begin
  if p_sender_digits is null or p_sender_digits !~ '^[1-9][0-9]{7,14}$'
    or length(coalesce(p_message_id,'')) not between 1 and 512 then return; end if;
  select owner_id into v_owner from public.whatsapp_accounts where phone_number_id = p_phone_id;
  if not found then return; end if;
  insert into automation.whatsapp_opt_out_events(phone_number_id,provider_message_id)
  values(p_phone_id,p_message_id) on conflict do nothing;
  if not found then return; end if;
  perform 1 from public.customers where owner_id = v_owner and phone_e164 = v_number order by id for update;
  insert into public.whatsapp_consent_events(owner_id,customer_id,phone_e164,opted_in,evidence)
  select owner_id,id,v_number,false,'WhatsApp opt-out keyword'
  from public.customers where owner_id = v_owner and phone_e164 = v_number;
end;
$$;
revoke all on function automation.capture_message_attempt(), automation.queue_payment_receipt(),
 public.record_whatsapp_health(text,text), public.record_whatsapp_opt_out(text,text,text)
 from public,anon,authenticated;
grant execute on function public.record_whatsapp_health(text,text), public.record_whatsapp_opt_out(text,text,text)
 to service_role;
revoke all on automation.whatsapp_opt_out_events, automation.message_attempts from public,anon,authenticated;
