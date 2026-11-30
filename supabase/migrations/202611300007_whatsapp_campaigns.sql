create table public.whatsapp_accounts (
  owner_id uuid primary key references public.owner_workspaces(owner_id),
  phone_number_id text not null unique check (phone_number_id ~ '^[0-9]+$'),
  enabled boolean not null default false
);

create table public.whatsapp_templates (
  owner_id uuid not null references public.whatsapp_accounts(owner_id),
  id uuid not null default gen_random_uuid(),
  provider_name text not null check (length(provider_name) between 1 and 512 and provider_name ~ '^[a-z0-9_]+$'),
  locale text not null check (locale in ('en','ta')),
  kind text not null check (kind in ('reminder','emergency','restoration','receipt')),
  approved boolean not null default false,
  cost_ceiling_paise integer not null check (cost_ceiling_paise > 0),
  primary key (owner_id,id),
  unique (owner_id,provider_name,locale)
);

create table public.whatsapp_preferences (
  owner_id uuid not null default auth.uid(),
  customer_id uuid not null,
  reminders boolean not null default true,
  announcements boolean not null default true,
  receipts boolean not null default true,
  primary key (owner_id,customer_id),
  foreign key (owner_id,customer_id) references public.customers
);

create table public.whatsapp_settings (
  owner_id uuid primary key default auth.uid() references public.owner_workspaces(owner_id),
  monthly_budget_paise bigint not null default 0 check (monthly_budget_paise between 0 and 100000000),
  automatic_reminders boolean not null default false
);

create table public.whatsapp_campaigns (
  owner_id uuid not null default auth.uid() references public.owner_workspaces(owner_id),
  id uuid not null default gen_random_uuid(),
  template_id uuid not null,
  customer_id uuid,
  route_group text check (length(route_group) <= 80),
  receipt_id uuid,
  notice text check (length(notice) <= 500),
  state text not null default 'draft' check (state in ('draft','confirmed','cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  primary key (owner_id,id),
  foreign key (owner_id,template_id) references public.whatsapp_templates,
  foreign key (owner_id,customer_id) references public.customers,
  foreign key (owner_id,receipt_id) references public.receipts
);

create table public.whatsapp_deliveries (
  owner_id uuid not null,
  id uuid not null default gen_random_uuid(),
  campaign_id uuid not null,
  customer_id uuid not null,
  destination text not null check (destination ~ '^\+[1-9][0-9]{7,14}$'),
  status text not null default 'queued'
    check (status in ('queued','dispatching','accepted','sent','delivered','read','failed','uncertain','cancelled')),
  provider_id text unique,
  budget_month date,
  reserved_paise integer not null default 0 check (reserved_paise >= 0),
  provider_time timestamptz,
  primary key (owner_id,id),
  unique (owner_id,campaign_id,customer_id),
  foreign key (owner_id,campaign_id) references public.whatsapp_campaigns,
  foreign key (owner_id,customer_id) references public.customers
);

create index whatsapp_deliveries_budget on public.whatsapp_deliveries (owner_id,budget_month)
  where reserved_paise > 0;

create table automation.reminder_snapshots (
  owner_id uuid not null,
  delivery_id uuid not null,
  outstanding_paise bigint not null check (outstanding_paise > 0),
  bills jsonb not null,
  primary key (owner_id,delivery_id),
  foreign key (owner_id,delivery_id) references public.whatsapp_deliveries
);

create table automation.whatsapp_webhook_events (
  phone_number_id text not null references public.whatsapp_accounts(phone_number_id),
  provider_id text not null,
  event text not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default clock_timestamp(),
  primary key (phone_number_id,provider_id,event,occurred_at)
);

do $$
declare relation text;
begin
  foreach relation in array array['whatsapp_accounts','whatsapp_templates','whatsapp_preferences',
    'whatsapp_settings','whatsapp_campaigns','whatsapp_deliveries']
  loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format('create policy own_read on public.%I for select to authenticated using (owner_id = (select auth.uid()))', relation);
  end loop;
end;
$$;

grant insert (template_id,customer_id,route_group,receipt_id,notice) on public.whatsapp_campaigns to authenticated;
create policy own_draft on public.whatsapp_campaigns for insert to authenticated with check (owner_id = (select auth.uid()));
grant insert (monthly_budget_paise,automatic_reminders), update (monthly_budget_paise,automatic_reminders)
  on public.whatsapp_settings to authenticated;
create policy own_settings on public.whatsapp_settings for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
grant insert (customer_id,reminders,announcements,receipts), update (reminders,announcements,receipts)
  on public.whatsapp_preferences to authenticated;
create policy own_preferences on public.whatsapp_preferences for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create function automation.whatsapp_audience(p_owner uuid,p_campaign uuid)
returns table (customer_id uuid, destination text)
language sql stable set search_path = '' as $$
  select c.id, contact.phone_e164
  from public.whatsapp_campaigns campaign
  join public.whatsapp_templates template on (template.owner_id,template.id) = (campaign.owner_id,campaign.template_id)
  join public.whatsapp_contacts contact on contact.owner_id = campaign.owner_id and contact.messaging_locale = template.locale
  join public.customers c on (c.owner_id,c.id) = (contact.owner_id,contact.customer_id)
  left join public.whatsapp_preferences pref on (pref.owner_id,pref.customer_id) = (c.owner_id,c.id)
  where campaign.owner_id = p_owner and campaign.id = p_campaign and template.approved
    and (campaign.customer_id is null or campaign.customer_id = c.id)
    and (campaign.route_group is null or campaign.route_group = c.route_group)
    and case template.kind
      when 'reminder' then coalesce(pref.reminders,true) and exists (
        select 1 from public.billing_balances b
        where b.owner_id = c.owner_id and b.customer_id = c.id and b.outstanding_paise > 0
      )
      when 'receipt' then coalesce(pref.receipts,true) and exists (
        select 1 from public.receipts r
        join public.payments p on (p.owner_id,p.id) = (r.owner_id,r.payment_id)
        where r.owner_id = c.owner_id and r.id = campaign.receipt_id and p.customer_id = c.id
          and not exists (select 1 from public.payment_reversals rev
            where (rev.owner_id,rev.payment_id) = (p.owner_id,p.id))
      )
      else coalesce(pref.announcements,true) and length(btrim(campaign.notice)) > 0
    end;
$$;

create function public.preview_whatsapp_campaign(p_campaign uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from automation.whatsapp_audience(auth.uid(),p_campaign);
$$;

create function public.confirm_whatsapp_campaign(p_campaign uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_count integer;
begin
  update public.whatsapp_campaigns set state = 'confirmed'
    where owner_id = v_owner and id = p_campaign and state = 'draft';
  if not found then raise exception 'Campaign is not a draft' using errcode = '22023'; end if;
  with deliveries as (
    insert into public.whatsapp_deliveries (owner_id,campaign_id,customer_id,destination)
    select v_owner,p_campaign,a.customer_id,a.destination
      from automation.whatsapp_audience(v_owner,p_campaign) a
    returning id
  )
  insert into automation.jobs (owner_id,kind,deduplication_key,payload)
  select v_owner,'whatsapp_delivery',id::text,jsonb_build_object('delivery_id',id) from deliveries;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'Campaign has no eligible recipients' using errcode = '22023'; end if;
  return v_count;
end;
$$;

create function public.cancel_whatsapp_campaign(p_campaign uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := auth.uid();
begin
  update public.whatsapp_campaigns set state = 'cancelled'
    where owner_id = v_owner and id = p_campaign and state in ('draft','confirmed');
  if not found then return false; end if;
  with cancelled as (
    update public.whatsapp_deliveries set status = 'cancelled'
    where owner_id = v_owner and campaign_id = p_campaign and status = 'queued'
    returning id
  )
  update automation.jobs j set state = 'cancelled',lease_token = null,lease_expires_at = null
  from cancelled c
  where j.owner_id = v_owner and j.kind = 'whatsapp_delivery' and j.deduplication_key = c.id::text
    and j.state in ('queued','leased');
  return true;
end;
$$;

revoke all on function automation.whatsapp_audience(uuid,uuid) from public,anon,authenticated;
revoke all on function public.preview_whatsapp_campaign(uuid), public.confirm_whatsapp_campaign(uuid),
  public.cancel_whatsapp_campaign(uuid) from public,anon,authenticated;
grant execute on function public.preview_whatsapp_campaign(uuid), public.confirm_whatsapp_campaign(uuid),
  public.cancel_whatsapp_campaign(uuid) to authenticated;
