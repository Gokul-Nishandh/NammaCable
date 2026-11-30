create schema if not exists automation;
revoke all on schema automation from public, anon, authenticated;

create table public.billing_settings (
  owner_id uuid primary key default auth.uid() references public.owner_workspaces(owner_id),
  enabled boolean not null default false,
  billing_day integer not null default 5 check (billing_day between 1 and 28),
  grace_days integer not null default 5 check (grace_days between 0 and 30)
);

create table public.billing_runs (
  owner_id uuid not null references public.owner_workspaces(owner_id),
  billing_month date not null,
  completed_at timestamptz not null default clock_timestamp(),
  bills_created integer not null check (bills_created >= 0),
  primary key (owner_id, billing_month)
);

create table public.customer_billing_history (
  owner_id uuid not null,
  customer_id uuid not null,
  effective_at timestamptz not null default clock_timestamp(),
  monthly_fee_paise bigint,
  active boolean not null,
  primary key (owner_id, customer_id, effective_at),
  foreign key (owner_id, customer_id) references public.customers
);

alter table public.billing_settings enable row level security;
alter table public.billing_runs enable row level security;
alter table public.customer_billing_history enable row level security;
revoke all on public.billing_settings, public.billing_runs, public.customer_billing_history
  from public, anon, authenticated;
grant select on public.billing_settings, public.billing_runs, public.customer_billing_history to authenticated;
grant insert (enabled, billing_day, grace_days), update (enabled, billing_day, grace_days)
  on public.billing_settings to authenticated;

create policy own_settings on public.billing_settings for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy own_runs on public.billing_runs for select to authenticated
  using (owner_id = (select auth.uid()));
create policy own_history on public.customer_billing_history for select to authenticated
  using (owner_id = (select auth.uid()));

insert into public.customer_billing_history (owner_id, customer_id, monthly_fee_paise, active)
select owner_id, id, monthly_fee_paise, active from public.customers;

create function automation.capture_billing_history()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (new.monthly_fee_paise, new.active)
      is not distinct from (old.monthly_fee_paise, old.active) then
    return new;
  end if;
  insert into public.customer_billing_history (owner_id, customer_id, effective_at, monthly_fee_paise, active)
  select new.owner_id, new.id,
    greatest(clock_timestamp(), max(effective_at) + interval '1 microsecond'),
    new.monthly_fee_paise, new.active
  from public.customer_billing_history
  where owner_id = new.owner_id and customer_id = new.id;
  return new;
end;
$$;
revoke all on function automation.capture_billing_history() from public, anon, authenticated;

create trigger capture_billing_history after insert or update of monthly_fee_paise, active
on public.customers for each row execute function automation.capture_billing_history();

create function automation.generate_current_month_bills(p_owner uuid)
returns integer language plpgsql set search_path = '' as $$
declare
  v_today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_created integer;
begin
  if p_owner is null then
    raise exception 'An owner is required' using errcode = '42501';
  end if;
  with eligible as materialized (
    select owner_id, id, monthly_fee_paise from public.customers
    where owner_id = p_owner and active and monthly_fee_paise is not null
    order by id for update
  ), inserted as (
    insert into public.monthly_bills (owner_id, customer_id, billing_month, billed_on, total_paise)
    select owner_id, id, date_trunc('month', v_today)::date, v_today, monthly_fee_paise
    from eligible order by id
    on conflict (owner_id, customer_id, billing_month) do nothing
    returning owner_id, id, total_paise
  )
  insert into public.bill_items (owner_id, bill_id, line_number, description, amount_paise)
  select owner_id, id, 1, 'Monthly cable service', total_paise from inserted;
  get diagnostics v_created = row_count;
  return v_created;
end;
$$;
revoke all on function automation.generate_current_month_bills(uuid) from public, anon, authenticated;

create or replace function public.generate_current_month_bills()
returns integer language sql security definer set search_path = '' as $$
  select automation.generate_current_month_bills(auth.uid());
$$;

create function public.run_scheduled_billing()
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (statement_timestamp() at time zone 'Asia/Kolkata')::date;
  v_month date := date_trunc('month', v_today)::date;
  v_owner uuid;
  v_runs integer := 0;
begin
  for v_owner in
    select settings.owner_id from public.billing_settings settings
    where settings.enabled and settings.billing_day <= extract(day from v_today)
      and not exists (select 1 from public.billing_runs runs
        where runs.owner_id = settings.owner_id and runs.billing_month = v_month)
    order by settings.owner_id
    limit 25 for update of settings skip locked
  loop
    insert into public.billing_runs (owner_id, billing_month, bills_created)
    values (v_owner, v_month, automation.generate_current_month_bills(v_owner));
    v_runs := v_runs + 1;
  end loop;
  return v_runs;
end;
$$;
revoke all on function public.run_scheduled_billing() from public, anon, authenticated;
grant execute on function public.run_scheduled_billing() to service_role;
