\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

do $$
declare
  v_customer uuid;
  v_outage uuid;
  v_case uuid;
  v_today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_day record;
begin
  select id into strict v_customer from public.customers where customer_number = 1;
  begin
    insert into public.customers (customer_number, display_name) values (99, 'New customer'), (1, 'Duplicate customer');
    raise exception 'Duplicate customer accepted';
  exception when unique_violation then null;
  end;
  if exists (select 1 from public.customers where customer_number = 99) then
    raise exception 'Failed customer batch committed partially';
  end if;

  update public.customers set phone_e164 = '+919000000001' where id = v_customer;
  perform public.set_whatsapp_consent(v_customer, true, 'Written consent');
  if (select count(*) from public.whatsapp_contacts) <> 1 then
    raise exception 'Opted-in contact is missing';
  end if;
  update public.customers set phone_e164 = '+919000000002' where id = v_customer;
  if exists (select 1 from public.whatsapp_contacts) then raise exception 'Consent carried to another number'; end if;
  perform public.set_whatsapp_consent(v_customer, false, 'Customer opted out');
  if exists (select 1 from public.whatsapp_contacts) then raise exception 'Opt-out failed'; end if;

  insert into public.service_cases (kind, route_group, details)
    values ('outage', 'East', 'Signal unavailable') returning id into v_outage;
  insert into public.service_cases (kind, customer_id, outage_id, details)
    values ('complaint', v_customer, v_outage, 'Signal unavailable at customer premises') returning id into v_case;
  perform public.resolve_service_case(v_case, 'Signal restored');
  if not exists (select 1 from public.service_cases where id = v_case and resolution = 'Signal restored') then
    raise exception 'Resolution was not recorded';
  end if;
  begin
    insert into public.service_cases (kind, customer_id, outage_id, details)
      values ('complaint', v_customer, v_case, 'Incorrect association');
    raise exception 'Complaint accepted a non-outage association';
  exception when foreign_key_violation then null;
  end;

  insert into public.expenses (spent_on, description, amount_paise) values (v_today, 'Connector replacement', 3000);
  begin
    perform public.close_cash_day(v_today, 15500);
    raise exception 'Accepted a cash discrepancy without an explanation';
  exception when check_violation then null;
  end;
  perform public.close_cash_day(v_today, 15500, '₹5 short');
  perform public.close_cash_day(v_today, 15500, '₹5 short');
  select * into strict v_day from public.daily_collection_report(v_today, v_today);
  if v_day.cash_paise <> 16000 or v_day.upi_paise <> 0 or v_day.expense_paise <> 3000
    or v_day.cash_at_close_paise <> 16000 or v_day.counted_cash_paise <> 15500 then
    raise exception 'Daily report did not reconcile';
  end if;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  if exists (select 1 from public.service_cases)
    or exists (select 1 from public.whatsapp_consent_events)
    or exists (select 1 from public.expenses)
    or exists (select 1 from public.daily_closings) then
    raise exception 'Owner isolation failed';
  end if;
end;
$$;
rollback;
