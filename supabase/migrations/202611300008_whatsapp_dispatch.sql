create function public.claim_whatsapp_jobs(p_limit integer default 10)
returns table(job_id uuid, lease_token uuid)
language sql security definer set search_path = '' as $$
  select j.id,j.lease_token from automation.claim_jobs(p_limit) j where j.kind = 'whatsapp_delivery';
$$;

create function public.prepare_whatsapp_delivery(p_job uuid,p_lease uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_job automation.jobs;
  v_delivery public.whatsapp_deliveries;
  v_campaign public.whatsapp_campaigns;
  v_template public.whatsapp_templates;
  v_account public.whatsapp_accounts;
  v_settings public.whatsapp_settings;
  v_month date := date_trunc('month',statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_balance bigint;
  v_bills jsonb;
  v_text text;
  v_spent bigint;
begin
  select * into v_job from automation.jobs where id = p_job and kind = 'whatsapp_delivery'
    and state = 'leased' and lease_token = p_lease and lease_expires_at > now();
  if not found then return null; end if;
  select * into strict v_delivery from public.whatsapp_deliveries
    where owner_id = v_job.owner_id and id = (v_job.payload->>'delivery_id')::uuid;
  select * into strict v_campaign from public.whatsapp_campaigns
    where owner_id = v_job.owner_id and id = v_delivery.campaign_id for update;
  select * into strict v_delivery from public.whatsapp_deliveries
    where owner_id = v_job.owner_id and id = v_delivery.id for update;
  perform 1 from public.customers
    where owner_id = v_job.owner_id and id = v_delivery.customer_id for update;
  select * into strict v_template from public.whatsapp_templates
    where owner_id = v_job.owner_id and id = v_campaign.template_id for share;
  select * into strict v_account from public.whatsapp_accounts where owner_id = v_job.owner_id for share;
  if not v_account.enabled then
    perform automation.transition_job(p_job,p_lease,'queued');
    return null;
  end if;
  if v_campaign.state <> 'confirmed' or v_delivery.status <> 'queued' or not exists (
    select 1 from automation.whatsapp_audience(v_job.owner_id,v_campaign.id) a
    where a.customer_id = v_delivery.customer_id and a.destination = v_delivery.destination
  ) then
    if automation.transition_job(p_job,p_lease,'cancelled') then
      update public.whatsapp_deliveries set status = 'cancelled'
      where owner_id = v_job.owner_id and id = v_delivery.id and status = 'queued';
    end if;
    return null;
  end if;

  select * into v_settings from public.whatsapp_settings where owner_id = v_job.owner_id for update;
  select coalesce(sum(reserved_paise),0) into v_spent from public.whatsapp_deliveries
    where owner_id = v_job.owner_id and budget_month = v_month;
  if v_spent + v_template.cost_ceiling_paise > coalesce(v_settings.monthly_budget_paise,0) then
    if automation.transition_job(p_job,p_lease,'cancelled') then
      update public.whatsapp_deliveries set status = 'cancelled'
      where owner_id = v_job.owner_id and id = v_delivery.id;
    end if;
    return null;
  end if;

  if v_template.kind = 'reminder' then
    select sum(b.outstanding_paise),jsonb_agg(jsonb_build_object('month',b.billing_month,'paise',b.outstanding_paise) order by b.billing_month),
      string_agg(to_char(b.billing_month,'YYYY-MM') || ' ' || (b.outstanding_paise / 100.0)::numeric(18,2)::text, ', ' order by b.billing_month)
    into v_balance,v_bills,v_text
    from public.billing_balances b
    where b.owner_id = v_job.owner_id and b.customer_id = v_delivery.customer_id and b.outstanding_paise > 0;
    if v_balance is null then return null; end if;
  elsif v_template.kind = 'receipt' then
    select (p.amount_paise / 100.0)::numeric(18,2)::text || ' (' || r.id::text || ')'
    into strict v_text from public.receipts r join public.payments p on (p.owner_id,p.id) = (r.owner_id,r.payment_id)
    where r.owner_id = v_job.owner_id and r.id = v_campaign.receipt_id;
  else
    v_text := v_campaign.notice;
  end if;
  v_text := regexp_replace(btrim(v_text),'[[:space:]]+',' ','g');
  if length(v_text) not between 1 and 800 then
    if automation.transition_job(p_job,p_lease,'failed') then
      update public.whatsapp_deliveries set status = 'failed'
      where owner_id = v_job.owner_id and id = v_delivery.id;
    end if;
    return null;
  end if;
  if not automation.transition_job(p_job,p_lease,'dispatching') then return null; end if;
  update public.whatsapp_deliveries set status = 'dispatching',budget_month = v_month,
    reserved_paise = v_template.cost_ceiling_paise
  where owner_id = v_job.owner_id and id = v_delivery.id;
  if v_template.kind = 'reminder' then
    insert into automation.reminder_snapshots values (v_job.owner_id,v_delivery.id,v_balance,v_bills);
  end if;
  return jsonb_build_object('phone_number_id',v_account.phone_number_id,'delivery_id',v_delivery.id,
    'destination',substring(v_delivery.destination from 2),'template',v_template.provider_name,
    'locale',v_template.locale,'text',v_text);
end;
$$;

create function public.finish_whatsapp_delivery(p_job uuid,p_lease uuid,p_outcome text,p_provider_id text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_job automation.jobs;
begin
  if p_outcome is null or p_outcome not in ('accepted','failed','uncertain')
    or ((p_outcome = 'accepted') <> (nullif(p_provider_id,'') is not null)) then
    raise exception 'Invalid provider outcome';
  end if;
  select * into v_job from automation.jobs where id = p_job and kind = 'whatsapp_delivery';
  if not found then return false; end if;
  perform 1 from public.whatsapp_deliveries where owner_id = v_job.owner_id
    and id = (v_job.payload->>'delivery_id')::uuid for update;
  if not automation.transition_job(p_job,p_lease,case when p_outcome = 'accepted' then 'succeeded' else p_outcome end) then
    return false;
  end if;
  update public.whatsapp_deliveries set provider_id = coalesce(provider_id,p_provider_id),
    status = case when status = 'dispatching' then p_outcome else status end,
    reserved_paise = case when p_outcome = 'failed' and status = 'dispatching' then 0 else reserved_paise end
  where owner_id = v_job.owner_id and id = (v_job.payload->>'delivery_id')::uuid;
  return true;
end;
$$;

create function public.record_whatsapp_status(p_phone_id text,p_provider_id text,p_status text,
  p_occurred_at timestamptz,p_delivery_id uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_owner uuid;
begin
  if p_status is null or p_status not in ('sent','delivered','read','failed') then return false; end if;
  select owner_id into v_owner from public.whatsapp_accounts where phone_number_id = p_phone_id;
  if not found then return false; end if;
  insert into automation.whatsapp_webhook_events values (p_phone_id,p_provider_id,p_status,p_occurred_at)
    on conflict do nothing;
  update public.whatsapp_deliveries set status = p_status, provider_id = p_provider_id, provider_time = p_occurred_at
  where owner_id = v_owner
    and (provider_id = p_provider_id or (provider_id is null and id = p_delivery_id))
    and case p_status
      when 'read' then status in ('dispatching','accepted','uncertain','failed','sent','delivered')
      when 'delivered' then status in ('dispatching','accepted','uncertain','failed','sent')
      when 'sent' then status in ('dispatching','accepted','uncertain') or (status = 'failed' and p_occurred_at > provider_time)
      when 'failed' then status in ('dispatching','accepted','uncertain') or (status = 'sent' and p_occurred_at >= provider_time)
    end;
  return true;
end;
$$;

revoke all on function public.claim_whatsapp_jobs(integer), public.prepare_whatsapp_delivery(uuid,uuid),
  public.finish_whatsapp_delivery(uuid,uuid,text,text), public.record_whatsapp_status(text,text,text,timestamptz,uuid)
  from public,anon,authenticated;
grant execute on function public.claim_whatsapp_jobs(integer), public.prepare_whatsapp_delivery(uuid,uuid),
  public.finish_whatsapp_delivery(uuid,uuid,text,text), public.record_whatsapp_status(text,text,text,timestamptz,uuid)
  to service_role;
