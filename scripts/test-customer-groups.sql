\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
insert into public.customer_groups (name) values ('North');
insert into public.customers (customer_number, display_name, monthly_fee_paise, preferred_method, phone_e164,
  service_address, route_group, box_number, messaging_locale)
values (77, 'Group customer', null, 'cash', '+919876543210', null, 'North', null, 'en');
insert into public.customers (customer_number, display_name, route_group)
values (78, 'Imported group customer', 'South');

do $$
begin
  if not exists (select 1 from public.customers where customer_number = 77 and route_group = 'North')
    or not exists (select 1 from public.customer_groups where name = 'South') then
    raise exception 'Customer or group was not saved';
  end if;
end;
$$;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  if exists (select 1 from public.customer_groups) then
    raise exception 'Group information leaked across owners';
  end if;
end;
$$;
rollback;
