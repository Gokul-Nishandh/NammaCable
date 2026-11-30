alter table public.customers
  add column monthly_fee_paise bigint check (monthly_fee_paise between 1 and 999999999),
  add column preferred_method text not null default 'cash' check (preferred_method in ('cash', 'upi')),
  add column active boolean not null default true;

grant insert (monthly_fee_paise, preferred_method) on public.customers to authenticated;
grant update (display_name, monthly_fee_paise, preferred_method, active) on public.customers to authenticated;
create policy owner_updates_customer on public.customers for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create function public.generate_current_month_bills()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_month date := date_trunc('month', statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_created integer;
begin
  with eligible as materialized (
    select owner_id, id, monthly_fee_paise from public.customers
    where owner_id = v_owner and active and monthly_fee_paise is not null
    order by id for update
  ), inserted as (
    insert into public.monthly_bills (owner_id, customer_id, billing_month, billed_on, total_paise)
    select owner_id, id, v_month, v_today, monthly_fee_paise
    from eligible
    order by id
    on conflict (owner_id, customer_id, billing_month) do nothing
    returning owner_id, id, total_paise
  )
  insert into public.bill_items (owner_id, bill_id, line_number, description, amount_paise)
  select owner_id, id, 1, 'Monthly cable service', total_paise from inserted;
  get diagnostics v_created = row_count;
  return v_created;
end;
$$;

create function public.collection_summary()
returns table (received_paise numeric, billed_paise numeric, allocated_paise numeric,
  pending_paise numeric, active_customers bigint)
language sql stable security invoker set search_path = ''
as $$
  with current_month as (
    select date_trunc('month', statement_timestamp() at time zone 'Asia/Kolkata')::date as starts
  )
  select
    (select coalesce(sum(net_paise), 0) from public.collection_entries, current_month
      where collection_date >= starts and collection_date < (starts + interval '1 month')::date),
    coalesce(sum(total_paise) filter (where billing_month = starts), 0),
    coalesce(sum(paid_paise) filter (where billing_month = starts), 0),
    coalesce(sum(outstanding_paise), 0),
    (select count(*) from public.customers where active)
  from public.billing_balances cross join current_month;
$$;

revoke all on function public.generate_current_month_bills(), public.collection_summary()
  from public, anon, authenticated;
grant execute on function public.generate_current_month_bills(), public.collection_summary()
  to authenticated;
