alter table public.customers
  add column phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  add column service_address text check (char_length(service_address) <= 300),
  add column route_group text check (char_length(route_group) <= 80),
  add column box_number text check (box_number ~ '^[A-Z0-9-]{1,40}$'),
  add column messaging_locale text not null default 'en' check (messaging_locale in ('en', 'ta'));
create unique index customers_owner_box_idx on public.customers (owner_id, box_number) where box_number is not null;
grant insert (phone_e164, service_address, route_group, box_number, messaging_locale),
  update (phone_e164, service_address, route_group, box_number, messaging_locale) on public.customers to authenticated;

create table public.whatsapp_consent_events (
  owner_id uuid not null default auth.uid(),
  id bigint generated always as identity,
  customer_id uuid not null,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  opted_in boolean not null,
  evidence text not null check (char_length(btrim(evidence)) between 1 and 300),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, id),
  foreign key (owner_id, customer_id) references public.customers
);
create index whatsapp_consent_customer_idx on public.whatsapp_consent_events (owner_id, customer_id, id desc);

create view public.whatsapp_contacts with (security_invoker = true) as
select c.owner_id, c.id as customer_id, c.display_name, c.phone_e164, c.messaging_locale
from public.customers c
cross join lateral (
  select e.phone_e164, e.opted_in from public.whatsapp_consent_events e
  where e.owner_id = c.owner_id and e.customer_id = c.id order by e.id desc limit 1
) consent
where c.active and consent.opted_in and consent.phone_e164 = c.phone_e164;

create table public.service_cases (
  owner_id uuid not null default auth.uid() references public.owner_workspaces(owner_id),
  id uuid not null default gen_random_uuid(),
  customer_id uuid,
  kind text not null check (kind in ('complaint', 'outage', 'follow_up')),
  route_group text check (char_length(route_group) <= 80),
  outage_id uuid,
  outage_kind text generated always as ('outage'::text) stored,
  details text not null check (char_length(btrim(details)) between 1 and 1000),
  due_on date,
  opened_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  resolution text check (char_length(btrim(resolution)) between 1 and 1000),
  primary key (owner_id, id),
  foreign key (owner_id, customer_id) references public.customers,
  unique (owner_id, id, kind),
  foreign key (owner_id, outage_id, outage_kind) references public.service_cases (owner_id, id, kind),
  check ((resolved_at is null) = (resolution is null)),
  check ((kind = 'outage' and char_length(btrim(route_group)) > 0 and route_group is not null and customer_id is null and outage_id is null)
    or (kind = 'complaint' and customer_id is not null)
    or (kind = 'follow_up' and customer_id is not null and due_on is not null and outage_id is null))
);
create index service_cases_open_idx on public.service_cases (owner_id, due_on, opened_at) where resolved_at is null;

create table public.expenses (
  owner_id uuid not null default auth.uid() references public.owner_workspaces(owner_id),
  id uuid not null default gen_random_uuid(),
  spent_on date not null,
  description text not null check (char_length(btrim(description)) between 1 and 160),
  amount_paise bigint not null check (amount_paise between 1 and 999999999),
  primary key (owner_id, id)
);
create index expenses_owner_date_idx on public.expenses (owner_id, spent_on);

create table public.daily_closings (
  owner_id uuid not null references public.owner_workspaces(owner_id),
  closing_date date not null,
  recorded_cash_paise numeric not null,
  counted_cash_paise bigint not null check (counted_cash_paise >= 0),
  notes text check (char_length(btrim(notes)) between 1 and 500),
  closed_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, closing_date),
  check (recorded_cash_paise = counted_cash_paise or notes is not null)
);

do $$
declare relation text;
begin
  foreach relation in array array['whatsapp_consent_events', 'service_cases', 'expenses', 'daily_closings'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format('create policy owner_reads on public.%I for select to authenticated using (owner_id = (select auth.uid()))', relation);
  end loop;
end;
$$;

revoke all on public.whatsapp_contacts from public, anon, authenticated;
grant select on public.whatsapp_contacts to authenticated;
grant insert (kind, customer_id, route_group, details, due_on, outage_id) on public.service_cases to authenticated;
grant insert (spent_on, description, amount_paise) on public.expenses to authenticated;
create policy owner_adds_case on public.service_cases for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy owner_adds_expense on public.expenses for insert to authenticated
  with check (owner_id = (select auth.uid()));

create function public.set_whatsapp_consent(p_customer_id uuid, p_opted_in boolean, p_evidence text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_phone text;
begin
  select phone_e164 into v_phone from public.customers
    where owner_id = auth.uid() and id = p_customer_id for update;
  if v_phone is null then raise exception 'Customer with a phone number required' using errcode = '22023'; end if;
  insert into public.whatsapp_consent_events (owner_id, customer_id, phone_e164, opted_in, evidence)
    values (auth.uid(), p_customer_id, v_phone, p_opted_in, btrim(p_evidence));
end;
$$;

create function public.resolve_service_case(p_case_id uuid, p_resolution text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  update public.service_cases set resolution = btrim(p_resolution), resolved_at = clock_timestamp()
    where owner_id = auth.uid() and id = p_case_id and resolved_at is null returning id into v_id;
  if not found then raise exception 'Open case not found' using errcode = 'P0002'; end if;
  return v_id;
end;
$$;

create function public.close_cash_day(p_date date, p_counted_paise bigint, p_notes text default null)
returns public.daily_closings language plpgsql security definer set search_path = '' as $$
declare v_closing public.daily_closings;
begin
  if p_date is null or not isfinite(p_date) or p_date > (statement_timestamp() at time zone 'Asia/Kolkata')::date then
    raise exception 'Choose a current or past business date' using errcode = '22023';
  end if;
  select * into v_closing from public.daily_closings where owner_id = auth.uid() and closing_date = p_date;
  if not found then
    insert into public.daily_closings (owner_id, closing_date, recorded_cash_paise, counted_cash_paise, notes)
    select auth.uid(), p_date, coalesce(sum(net_paise), 0), p_counted_paise, nullif(btrim(p_notes), '')
    from public.collection_entries where owner_id = auth.uid() and method = 'cash' and collection_date = p_date
    on conflict (owner_id, closing_date) do nothing returning * into v_closing;
    if not found then
      select * into strict v_closing from public.daily_closings where owner_id = auth.uid() and closing_date = p_date;
    end if;
  end if;
  if row(v_closing.counted_cash_paise, v_closing.notes) is distinct from row(p_counted_paise, nullif(btrim(p_notes), '')) then
    raise exception 'This day already has a closing with different details' using errcode = '23505';
  end if;
  return v_closing;
end;
$$;

create function public.daily_collection_report(p_from date, p_to date)
returns table (business_date date, cash_paise numeric, upi_paise numeric, expense_paise numeric,
  cash_at_close_paise numeric, counted_cash_paise bigint, closing_notes text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to)
    or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Choose a valid range of at most 367 days' using errcode = '22023';
  end if;

  return query
  with days as (select p_from + day as date from generate_series(0, p_to - p_from) as dates(day)),
  movements as (
    select collection_date,
      sum(net_paise) filter (where method = 'cash') as cash,
      sum(net_paise) filter (where method = 'upi') as upi
    from public.collection_entries where collection_date between p_from and p_to group by collection_date
  ), costs as (
    select spent_on, sum(amount_paise) as amount
    from public.expenses where spent_on between p_from and p_to group by spent_on
  )
  select days.date, coalesce(m.cash, 0), coalesce(m.upi, 0), coalesce(costs.amount, 0),
    c.recorded_cash_paise, c.counted_cash_paise, c.notes
  from days left join movements m on m.collection_date = days.date
  left join costs on costs.spent_on = days.date
  left join public.daily_closings c on c.closing_date = days.date and c.owner_id = auth.uid()
  order by days.date;
end;
$$;

revoke all on function public.set_whatsapp_consent(uuid, boolean, text),
  public.resolve_service_case(uuid, text), public.close_cash_day(date, bigint, text),
  public.daily_collection_report(date, date) from public, anon, authenticated;
grant execute on function public.set_whatsapp_consent(uuid, boolean, text),
  public.resolve_service_case(uuid, text), public.close_cash_day(date, bigint, text),
  public.daily_collection_report(date, date) to authenticated;
