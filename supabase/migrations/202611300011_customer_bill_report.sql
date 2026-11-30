create function public.customer_bill_report(p_from date, p_to date, p_group text default null)
returns table (
  bill_id uuid, group_name text, customer_number bigint, customer_name text, box_number text,
  billing_month date, billed_on date, bill_paise bigint, paid_paise bigint,
  outstanding_paise bigint, status text, cash_in_range_paise bigint, upi_in_range_paise bigint
)
language sql stable security invoker set search_path = '' as $$
  with movements as (
    select a.owner_id, a.bill_id, e.collection_date, e.method,
      case when e.net_paise < 0 then -a.amount_paise else a.amount_paise end as amount
    from public.collection_entries e
    join public.payment_allocations a on (a.owner_id,a.payment_id) = (e.owner_id,e.payment_id)
    where e.owner_id = (select auth.uid()) and e.collection_date <= p_to
  ), totals as (
    select owner_id, bill_id, sum(amount)::bigint as paid,
      coalesce(sum(amount) filter (where collection_date >= p_from and method = 'cash'), 0)::bigint as cash,
      coalesce(sum(amount) filter (where collection_date >= p_from and method = 'upi'), 0)::bigint as upi,
      bool_or(collection_date >= p_from) as moved
    from movements group by owner_id, bill_id
  )
  select b.id, c.route_group, c.customer_number, c.display_name, c.box_number,
    b.billing_month,b.billed_on,b.total_paise,coalesce(t.paid,0),
    b.total_paise-coalesce(t.paid,0),
    case when coalesce(t.paid,0) = 0 then 'unpaid' when t.paid = b.total_paise then 'paid' else 'partial' end,
    coalesce(t.cash,0),coalesce(t.upi,0)
  from public.monthly_bills b
  join public.customers c on (c.owner_id,c.id) = (b.owner_id,b.customer_id)
  left join totals t on (t.owner_id,t.bill_id) = (b.owner_id,b.id)
  where b.owner_id = (select auth.uid()) and p_from <= p_to and b.billed_on <= p_to
    and (b.billed_on >= p_from or t.moved)
    and (p_group is null or c.route_group = p_group)
  order by c.route_group nulls last,c.customer_number,b.billing_month,b.id;
$$;
revoke all on function public.customer_bill_report(date,date,text) from public,anon,authenticated;
grant execute on function public.customer_bill_report(date,date,text) to authenticated;

alter table public.billing_settings alter column billing_day set default 1;
