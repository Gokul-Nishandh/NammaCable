create table public.customer_groups (
  owner_id uuid not null default auth.uid() references public.owner_workspaces(owner_id),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 80),
  primary key (owner_id, name)
);

alter table public.customer_groups enable row level security;
revoke all on public.customer_groups from public, anon, authenticated;
grant select on public.customer_groups to authenticated;
grant insert (name) on public.customer_groups to authenticated;

create policy owner_reads_groups on public.customer_groups for select to authenticated
  using (owner_id = (select auth.uid()));
create policy owner_creates_groups on public.customer_groups for insert to authenticated
  with check (owner_id = (select auth.uid()));

insert into public.customer_groups (owner_id, name)
select owner_id, route_group from public.customers
where route_group = btrim(route_group) and char_length(route_group) between 1 and 80
union
select owner_id, route_group from public.service_cases
where route_group = btrim(route_group) and char_length(route_group) between 1 and 80;

create function automation.remember_customer_group()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.route_group is not null and char_length(btrim(new.route_group)) between 1 and 80 then
    insert into public.customer_groups (owner_id, name)
    values (new.owner_id, btrim(new.route_group)) on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function automation.remember_customer_group() from public, anon, authenticated;

create trigger remember_customer_group after insert or update of route_group
  on public.customers for each row execute function automation.remember_customer_group();
