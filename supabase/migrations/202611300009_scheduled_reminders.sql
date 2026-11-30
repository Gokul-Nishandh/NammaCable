create table automation.automatic_reminder_runs (
  owner_id uuid not null,
  customer_id uuid not null,
  billing_month date not null,
  campaign_id uuid not null,
  primary key (owner_id,customer_id,billing_month),
  foreign key (owner_id,customer_id) references public.customers,
  foreign key (owner_id,campaign_id) references public.whatsapp_campaigns
);

create function public.enqueue_scheduled_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_month date := date_trunc('month',v_today)::date;
  v_target record;
  v_campaign uuid;
  v_delivery uuid;
  v_count integer := 0;
begin
  for v_target in
    select c.owner_id,c.id,contact.phone_e164,template.id template_id
    from public.customers c
    join public.whatsapp_contacts contact on (contact.owner_id,contact.customer_id) = (c.owner_id,c.id)
    join public.whatsapp_settings settings on settings.owner_id = c.owner_id and settings.automatic_reminders
      and settings.monthly_budget_paise > 0
    join public.whatsapp_accounts account on account.owner_id = c.owner_id and account.enabled
    left join public.billing_settings billing on billing.owner_id = c.owner_id
    left join public.whatsapp_preferences pref on (pref.owner_id,pref.customer_id) = (c.owner_id,c.id)
    cross join lateral (
      select t.id from public.whatsapp_templates t where t.owner_id = c.owner_id
        and t.approved and t.kind = 'reminder' and t.locale = contact.messaging_locale
      order by t.id limit 1
    ) template
    where coalesce(pref.reminders,true)
      and exists (select 1 from public.billing_balances b
        where b.owner_id = c.owner_id and b.customer_id = c.id and b.outstanding_paise > 0
          and b.billed_on + coalesce(billing.grace_days,5) < v_today)
      and not exists (select 1 from automation.automatic_reminder_runs r
        where (r.owner_id,r.customer_id,r.billing_month) = (c.owner_id,c.id,v_month))
    order by c.owner_id,c.id limit 100
  loop
    if not pg_try_advisory_xact_lock(hashtextextended(v_target.owner_id::text || v_target.id::text,1)) then
      continue;
    end if;
    if exists (select 1 from automation.automatic_reminder_runs r
      where (r.owner_id,r.customer_id,r.billing_month) = (v_target.owner_id,v_target.id,v_month)) then
      continue;
    end if;
    insert into public.whatsapp_campaigns (owner_id,template_id,customer_id,state)
    values (v_target.owner_id,v_target.template_id,v_target.id,'confirmed') returning id into v_campaign;
    insert into automation.automatic_reminder_runs values (v_target.owner_id,v_target.id,v_month,v_campaign);
    insert into public.whatsapp_deliveries (owner_id,campaign_id,customer_id,destination)
    values (v_target.owner_id,v_campaign,v_target.id,v_target.phone_e164) returning id into v_delivery;
    insert into automation.jobs (owner_id,kind,deduplication_key,payload)
    values (v_target.owner_id,'whatsapp_delivery',v_delivery::text,jsonb_build_object('delivery_id',v_delivery));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.enqueue_scheduled_reminders() from public,anon,authenticated;
grant execute on function public.enqueue_scheduled_reminders() to service_role;

create or replace function public.claim_whatsapp_jobs(p_limit integer default 10)
returns table(job_id uuid, lease_token uuid)
language plpgsql security definer set search_path = '' as $$
begin
  return query select j.id,j.lease_token from automation.claim_jobs(p_limit) j
    where j.kind = 'whatsapp_delivery';
  with changed as (
    select d.owner_id,d.id,j.state from public.whatsapp_deliveries d
    join automation.jobs j on j.owner_id = d.owner_id and j.deduplication_key = d.id::text
      and j.kind = 'whatsapp_delivery'
    where (d.status = 'dispatching' and j.state = 'uncertain') or (d.status = 'queued' and j.state = 'failed')
    limit 100 for update of d skip locked
  )
  update public.whatsapp_deliveries d set status = changed.state
  from changed where (d.owner_id,d.id) = (changed.owner_id,changed.id);
end;
$$;

grant insert (provider_name,locale,kind,cost_ceiling_paise)
  on public.whatsapp_templates to authenticated;
alter table public.whatsapp_templates alter column owner_id set default auth.uid();
create policy draft_own_template on public.whatsapp_templates for insert to authenticated
  with check (owner_id = (select auth.uid()) and not approved);
