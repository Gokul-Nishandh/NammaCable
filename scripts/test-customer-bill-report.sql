\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  customer uuid;
  bill uuid;
  today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  row record;
begin
  insert into public.customers (customer_number,display_name,route_group)
  values (98,'Report fixture','North test') returning id into customer;
  bill := public.create_monthly_bill(customer,date_trunc('month',today)::date,
    '[{"description":"Cable service","amount_paise":15000}]');
  select * into strict row from public.customer_bill_report(today,today,'North test');
  if row.status <> 'unpaid' or row.bill_paise <> 15000 or row.outstanding_paise <> 15000 then
    raise exception 'Unpaid bill is incorrect';
  end if;
  perform public.record_payment(customer,gen_random_uuid(),10000,'cash',jsonb_build_object(bill::text,10000));
  perform public.record_payment(customer,gen_random_uuid(),5000,'upi',jsonb_build_object(bill::text,5000));
  select * into strict row from public.customer_bill_report(today,today,'North test');
  if row.status <> 'paid' or row.paid_paise <> 15000 or row.cash_in_range_paise <> 10000 or row.upi_in_range_paise <> 5000 then
    raise exception 'Paid bill or collection amounts are incorrect';
  end if;
  if exists (select 1 from public.customer_bill_report(today,today,'Different test group')) then
    raise exception 'Group filter was ignored';
  end if;
end;
$$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  if exists (select 1 from public.customer_bill_report(current_date - 1,current_date + 1,'North test')) then
    raise exception 'Customer report crossed owner boundary';
  end if;
end;
$$;
rollback;
