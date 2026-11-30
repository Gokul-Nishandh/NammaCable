\set ON_ERROR_STOP on
begin;
insert into public.whatsapp_accounts (owner_id,phone_number_id,enabled)
values ('10000000-0000-4000-8000-000000000001','1234',true);
insert into public.whatsapp_settings (owner_id,monthly_budget_paise)
values ('10000000-0000-4000-8000-000000000001',10);
insert into public.whatsapp_templates (owner_id,id,provider_name,locale,kind,approved,cost_ceiling_paise)
values ('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',
  'reminder','en','reminder',true,10);
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  v_customer uuid;
  v_draft uuid;
  v_job record;
  v_payload jsonb;
  v_delivery uuid;
begin
  update public.customers set phone_e164 = '+919876543210' where customer_number = 1 returning id into strict v_customer;
  perform public.set_whatsapp_consent(v_customer,true,'Test consent');
  insert into public.whatsapp_campaigns (template_id,customer_id)
  values ('30000000-0000-4000-8000-000000000001',v_customer) returning id into v_draft;
  perform public.confirm_whatsapp_campaign(v_draft);
  select * into strict v_job from public.claim_whatsapp_jobs(1);
  v_payload := public.prepare_whatsapp_delivery(v_job.job_id,v_job.lease_token);
  if v_payload->>'destination' is distinct from '919876543210' then raise exception 'Invalid dispatch'; end if;
  v_delivery := (v_payload->>'delivery_id')::uuid;
  perform public.record_whatsapp_status('1234','wamid.test','read',now(),v_delivery);
  perform public.record_whatsapp_status('1234','wamid.test','read',now(),v_delivery);
  perform public.record_whatsapp_status('1234','wamid.test','sent',now() - interval '1 minute',v_delivery);
  perform public.finish_whatsapp_delivery(v_job.job_id,v_job.lease_token,'accepted','wamid.test');
  if (select status from public.whatsapp_deliveries where id = v_delivery) <> 'read'
    or (select count(*) from automation.whatsapp_webhook_events) <> 2 then
    raise exception 'Webhook ordering or deduplication failed';
  end if;
  insert into public.whatsapp_campaigns (template_id,customer_id)
  values ('30000000-0000-4000-8000-000000000001',v_customer) returning id into v_draft;
  perform public.confirm_whatsapp_campaign(v_draft);
  select * into strict v_job from public.claim_whatsapp_jobs(1);
  if public.prepare_whatsapp_delivery(v_job.job_id,v_job.lease_token) is not null then
    raise exception 'Budget was exceeded';
  end if;
  update public.whatsapp_settings set automatic_reminders = true;
  update public.monthly_bills set billed_on = current_date - 20 where customer_id = v_customer;
  if public.enqueue_scheduled_reminders() <> 1 then
    raise exception 'Expected a scheduled overdue reminder';
  end if;
  if public.enqueue_scheduled_reminders() <> 0 then
    raise exception 'Automatic reminder did not deduplicate';
  end if;
end;
$$;
rollback;
