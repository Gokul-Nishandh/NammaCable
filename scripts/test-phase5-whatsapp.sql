\set ON_ERROR_STOP on
begin;
insert into public.whatsapp_accounts (owner_id,phone_number_id,enabled)
values ('10000000-0000-4000-8000-000000000001','1234',true);
insert into public.whatsapp_settings (owner_id,monthly_budget_paise,automatic_receipts)
values ('10000000-0000-4000-8000-000000000001',100,true);
insert into public.whatsapp_templates (owner_id,provider_name,locale,kind,approved,cost_ceiling_paise,provider_language)
values ('10000000-0000-4000-8000-000000000001','payment_receipt','en','receipt',true,10,'en_US');

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  c uuid;
  b uuid;
  j record;
  v_payload jsonb;
begin
  update public.customers set phone_e164 = '+919876543210'
    where owner_id = auth.uid() and customer_number = 1 returning id into strict c;
  perform public.set_whatsapp_consent(c,true,'Receipt test');
  perform public.record_whatsapp_health('1234','reachable');
  b := public.create_monthly_bill(c,'2025-03-01','[{"description":"Receipt fixture","amount_paise":2000}]');
  perform public.record_payment(c,gen_random_uuid(),1000,'cash',jsonb_build_object(b::text,1000));
  select * into strict j from public.claim_whatsapp_jobs(1);
  v_payload := public.prepare_whatsapp_delivery(j.job_id,j.lease_token);
  if v_payload->>'locale' is distinct from 'en_US' or position('First network' in v_payload->>'text') = 0 then
    raise exception 'Receipt locale or personalization missing';
  end if;
  perform public.finish_whatsapp_delivery(j.job_id,j.lease_token,'accepted','phase5.test');
  perform public.record_whatsapp_opt_out('1234','stop.test','919876543210');
  perform public.record_whatsapp_opt_out('1234','stop.test','919876543210');
  if exists (select 1 from public.whatsapp_contacts where customer_id = c)
    or (select count(*) from automation.whatsapp_opt_out_events) <> 1
    or not exists (select 1 from automation.message_attempts where job_id = j.job_id and state = 'succeeded')
    or not exists (select 1 from public.whatsapp_account_health where owner_id = auth.uid() and state = 'reachable') then
    raise exception 'Consent withdrawal, job attempt or health tracking failed';
  end if;
  perform public.record_payment(c,gen_random_uuid(),1000,'cash',jsonb_build_object(b::text,1000));
  if exists (select 1 from public.claim_whatsapp_jobs(1)) then
    raise exception 'Receipt queued after consent withdrawal';
  end if;
end;
$$;
rollback;
