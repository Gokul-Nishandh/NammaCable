\set ON_ERROR_STOP on
begin;
insert into public.whatsapp_accounts (owner_id,phone_number_id)
values ('10000000-0000-4000-8000-000000000001','1234');
insert into public.whatsapp_templates (owner_id,id,provider_name,locale,kind,approved,cost_ceiling_paise)
values ('10000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',
  'reminder','en','reminder',true,10);

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  v_customer uuid;
  v_campaign uuid;
begin
  update public.customers set phone_e164 = '+919876543210' where customer_number = 1 returning id into strict v_customer;
  perform public.set_whatsapp_consent(v_customer,true,'Test consent');
  insert into public.whatsapp_campaigns (template_id,customer_id)
  values ('30000000-0000-4000-8000-000000000001',v_customer) returning id into v_campaign;
  if public.preview_whatsapp_campaign(v_campaign) <> 1 then
    raise exception 'Consented customer with dues missing';
  end if;
  perform public.set_whatsapp_consent(v_customer,false,'Test withdrawal');
  if public.preview_whatsapp_campaign(v_campaign) <> 0 then
    raise exception 'Revoked consent was ignored';
  end if;
  perform public.set_whatsapp_consent(v_customer,true,'Test reconsent');
  if public.confirm_whatsapp_campaign(v_campaign) <> 1 then
    raise exception 'Expected one delivery';
  end if;
  if not public.cancel_whatsapp_campaign(v_campaign) then
    raise exception 'Expected cancellation';
  end if;
  if not exists (select 1 from public.whatsapp_deliveries where campaign_id = v_campaign and status = 'cancelled') then
    raise exception 'Cancelled campaign left a queued delivery';
  end if;
end;
$$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  if exists (select 1 from public.whatsapp_templates)
    or exists (select 1 from public.whatsapp_campaigns)
    or exists (select 1 from public.whatsapp_deliveries) then
    raise exception 'WhatsApp data leaked across owners';
  end if;
end;
$$;
reset role;
do $$
begin
  if exists (select 1 from automation.claim_jobs(50)) then
    raise exception 'Cancelled job could be leased';
  end if;
end;
$$;
rollback;
