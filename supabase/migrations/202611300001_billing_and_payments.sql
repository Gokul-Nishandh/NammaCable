create table public.customers (
  owner_id uuid not null default auth.uid() references public.owner_workspaces(owner_id),
  id uuid not null default gen_random_uuid(),
  customer_number bigint not null check (customer_number > 0),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 160),
  primary key (owner_id, id),
  unique (owner_id, customer_number)
);

create table public.monthly_bills (
  owner_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  billing_month date not null check (extract(day from billing_month) = 1),
  billed_on date not null,
  total_paise bigint not null check (total_paise > 0),
  primary key (owner_id, id),
  unique (owner_id, customer_id, billing_month),
  unique (owner_id, customer_id, id),
  foreign key (owner_id, customer_id) references public.customers
);

create table public.bill_items (
  owner_id uuid not null,
  bill_id uuid not null,
  line_number integer not null check (line_number > 0),
  description text not null check (char_length(btrim(description)) between 1 and 160),
  amount_paise bigint not null check (amount_paise > 0),
  primary key (owner_id, bill_id, line_number),
  foreign key (owner_id, bill_id) references public.monthly_bills
);

create table public.payments (
  owner_id uuid not null,
  id uuid not null default gen_random_uuid(),
  customer_id uuid not null,
  request_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  method text not null check (method in ('cash', 'upi')),
  reference text check (char_length(reference) <= 160),
  notes text check (char_length(notes) <= 500),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, id),
  unique (owner_id, request_id),
  unique (owner_id, customer_id, id),
  foreign key (owner_id, customer_id) references public.customers
);

create table public.payment_allocations (
  owner_id uuid not null,
  customer_id uuid not null,
  payment_id uuid not null,
  bill_id uuid not null,
  amount_paise bigint not null check (amount_paise > 0),
  primary key (owner_id, payment_id, bill_id),
  foreign key (owner_id, customer_id, payment_id) references public.payments (owner_id, customer_id, id),
  foreign key (owner_id, customer_id, bill_id) references public.monthly_bills (owner_id, customer_id, id)
);

create table public.payment_reversals (
  owner_id uuid not null,
  payment_id uuid not null,
  request_id uuid not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  reversed_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, payment_id),
  unique (owner_id, request_id),
  foreign key (owner_id, payment_id) references public.payments
);

create table public.receipts (
  owner_id uuid not null,
  id uuid not null default gen_random_uuid(),
  payment_id uuid not null,
  issued_at timestamptz not null,
  customer_number bigint not null,
  customer_name text not null,
  network_name text not null,
  primary key (owner_id, id),
  unique (owner_id, payment_id),
  foreign key (owner_id, payment_id) references public.payments
);

do $$
declare relation text;
begin
  foreach relation in array array[
    'customers', 'monthly_bills', 'bill_items', 'payments',
    'payment_allocations', 'payment_reversals', 'receipts'
  ] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format('create policy owner_reads on public.%I for select to authenticated
      using (owner_id = (select auth.uid()))', relation);
  end loop;
end;
$$;

grant insert (customer_number, display_name) on public.customers to authenticated;
create policy owner_creates_customer on public.customers for insert to authenticated
  with check (owner_id = (select auth.uid()));

create index monthly_bills_owner_month_idx on public.monthly_bills (owner_id, billing_month);
create index payment_allocations_bill_idx on public.payment_allocations (owner_id, bill_id);
create index payments_owner_recorded_idx on public.payments (owner_id, recorded_at);
create index payment_reversals_owner_date_idx on public.payment_reversals (owner_id, reversed_at);

create view public.billing_balances with (security_invoker = true) as
select b.*, coalesce(ledger.paid_paise, 0)::bigint as paid_paise,
  (b.total_paise - coalesce(ledger.paid_paise, 0))::bigint as outstanding_paise,
  case
    when ledger.paid_paise is null then 'unpaid'
    when ledger.paid_paise = b.total_paise then 'paid'
    else 'partial'
  end as status
from public.monthly_bills b
left join (
  select a.owner_id, a.bill_id, sum(a.amount_paise) as paid_paise
  from public.payment_allocations a
  where not exists (
    select 1 from public.payment_reversals r
    where r.owner_id = a.owner_id and r.payment_id = a.payment_id
  )
  group by a.owner_id, a.bill_id
) ledger on ledger.owner_id = b.owner_id and ledger.bill_id = b.id;

create view public.collection_entries with (security_invoker = true) as
select p.owner_id, p.id as payment_id, p.method,
  (p.recorded_at at time zone 'Asia/Kolkata')::date as collection_date,
  p.amount_paise as net_paise
from public.payments p
union all
select p.owner_id, p.id, p.method,
  (r.reversed_at at time zone 'Asia/Kolkata')::date, -p.amount_paise
from public.payment_reversals r
join public.payments p on p.owner_id = r.owner_id and p.id = r.payment_id;

revoke all on public.billing_balances, public.collection_entries from public, anon, authenticated;
grant select on public.billing_balances, public.collection_entries to authenticated;

create function public.create_monthly_bill(p_customer_id uuid, p_billing_month date, p_items jsonb)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_bill uuid;
  v_total bigint;
begin
  perform 1 from public.customers
    where owner_id = v_owner and id = p_customer_id for update;
  if not found then raise exception 'Customer not found' using errcode = 'P0002'; end if;

  if p_billing_month is null or extract(day from p_billing_month) <> 1
    or not isfinite(p_billing_month) or p_billing_month > v_today then
    raise exception 'Billing month must start on the first day of a current or past month'
      using errcode = '22023';
  end if;

  select id into v_bill from public.monthly_bills
    where owner_id = v_owner and customer_id = p_customer_id and billing_month = p_billing_month;
  if found then return v_bill; end if;

  if jsonb_typeof(p_items) is distinct from 'array' or p_items = '[]'::jsonb then
    raise exception 'A bill requires at least one line item' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_items) as line(item)
    where jsonb_typeof(item->'description') is distinct from 'string'
      or jsonb_typeof(item->'amount_paise') is distinct from 'number'
      or item->>'amount_paise' !~ '^[1-9][0-9]*$'
  ) then
    raise exception 'Line items require a description and positive integer paise' using errcode = '22023';
  end if;

  select sum((item->>'amount_paise')::bigint) into v_total from jsonb_array_elements(p_items) as line(item);
  insert into public.monthly_bills (owner_id, customer_id, billing_month, billed_on, total_paise)
    values (v_owner, p_customer_id, p_billing_month, v_today, v_total) returning id into v_bill;
  insert into public.bill_items (owner_id, bill_id, line_number, description, amount_paise)
    select v_owner, v_bill, position, btrim(item->>'description'), (item->>'amount_paise')::bigint
    from jsonb_array_elements(p_items) with ordinality as line(item, position);
  return v_bill;
end;
$$;

create function public.record_payment(
  p_customer_id uuid, p_request_id uuid, p_amount_paise bigint, p_method text,
  p_allocations jsonb, p_reference text default null, p_notes text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_customer public.customers%rowtype;
  v_payment public.payments%rowtype;
  v_receipt uuid;
  v_allocations jsonb;
begin
  -- Serialize all ledger mutations for this customer before reading balances.
  select * into v_customer from public.customers
    where owner_id = v_owner and id = p_customer_id for update;
  if not found then raise exception 'Customer not found' using errcode = 'P0002'; end if;

  if jsonb_typeof(p_allocations) is distinct from 'object' or p_allocations = '{}'::jsonb then
    raise exception 'Provide bill IDs mapped to their allocation amounts' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_each(p_allocations) a
    where jsonb_typeof(a.value) <> 'number' or a.value::text !~ '^[1-9][0-9]*$'
      or a.key <> (a.key::uuid)::text
  ) or p_amount_paise is distinct from (
    select sum(a.value::bigint) from jsonb_each(p_allocations) a
  ) then
    raise exception 'Use canonical bill UUIDs and positive integer allocations totaling the payment'
      using errcode = '22023';
  end if;

  insert into public.payments (owner_id, customer_id, request_id, amount_paise, method, reference, notes)
    values (v_owner, p_customer_id, p_request_id, p_amount_paise, p_method, p_reference, p_notes)
    on conflict (owner_id, request_id) do nothing returning * into v_payment;
  if not found then
    select * into strict v_payment from public.payments where owner_id = v_owner and request_id = p_request_id;
    select jsonb_object_agg(bill_id, amount_paise) into v_allocations
      from public.payment_allocations where owner_id = v_owner and payment_id = v_payment.id;
    if row(v_payment.customer_id, v_payment.amount_paise, v_payment.method, v_payment.reference,
      v_payment.notes, v_allocations) is distinct from row(p_customer_id, p_amount_paise, p_method,
      p_reference, p_notes, p_allocations) then
      raise exception 'Payment request ID already used with different data' using errcode = '23505';
    end if;
    select id into strict v_receipt from public.receipts
      where owner_id = v_owner and payment_id = v_payment.id;
    return v_receipt;
  end if;

  if exists (
    select 1 from jsonb_each(p_allocations) a
    left join public.billing_balances b
      on b.owner_id = v_owner and b.customer_id = p_customer_id and b.id = a.key::uuid
    where b.id is null or a.value::bigint > b.outstanding_paise
  ) then
    raise exception 'Allocation exceeds the outstanding balance or bill is unavailable' using errcode = '22023';
  end if;

  insert into public.payment_allocations (owner_id, customer_id, payment_id, bill_id, amount_paise)
    select v_owner, p_customer_id, v_payment.id, a.key::uuid, a.value::bigint from jsonb_each(p_allocations) a;
  insert into public.receipts (owner_id, payment_id, issued_at, customer_number, customer_name, network_name)
    select v_owner, v_payment.id, v_payment.recorded_at, v_customer.customer_number,
      v_customer.display_name, w.network_name from public.owner_workspaces w where w.owner_id = v_owner
    returning id into strict v_receipt;
  return v_receipt;
end;
$$;

create function public.reverse_payment(p_payment_id uuid, p_request_id uuid, p_reason text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_customer uuid;
  v_reversal public.payment_reversals%rowtype;
begin
  select customer_id into v_customer from public.payments where owner_id = v_owner and id = p_payment_id;
  if not found then raise exception 'Payment not found' using errcode = 'P0002'; end if;
  perform 1 from public.customers where owner_id = v_owner and id = v_customer for update;

  insert into public.payment_reversals (owner_id, payment_id, request_id, reason)
    values (v_owner, p_payment_id, p_request_id, btrim(p_reason))
    on conflict do nothing returning * into v_reversal;
  if not found then
    select * into v_reversal from public.payment_reversals
      where owner_id = v_owner and payment_id = p_payment_id;
    if row(v_reversal.request_id, v_reversal.reason) is distinct from row(p_request_id, btrim(p_reason)) then
      raise exception 'Payment already reversed or reversal request ID already used' using errcode = '23505';
    end if;
  end if;
  return v_reversal.payment_id;
end;
$$;

revoke all on function public.create_monthly_bill(uuid, date, jsonb),
  public.record_payment(uuid, uuid, bigint, text, jsonb, text, text),
  public.reverse_payment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_monthly_bill(uuid, date, jsonb),
  public.record_payment(uuid, uuid, bigint, text, jsonb, text, text),
  public.reverse_payment(uuid, uuid, text) to authenticated;
