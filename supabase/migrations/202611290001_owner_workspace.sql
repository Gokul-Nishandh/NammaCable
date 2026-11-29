create table public.owner_workspaces (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  operator_name text not null check (char_length(btrim(operator_name)) between 1 and 80),
  network_name text not null check (char_length(btrim(network_name)) between 1 and 100),
  business_phone text not null default '' check (char_length(business_phone) <= 25),
  business_address text not null default '' check (char_length(business_address) <= 240),
  upi_id text not null default '' check (char_length(upi_id) <= 100),
  locale text not null default 'en' check (locale in ('en', 'ta'))
);

alter table public.owner_workspaces enable row level security;
revoke all on public.owner_workspaces from anon, authenticated;
grant select, insert on public.owner_workspaces to authenticated;
grant update (operator_name, network_name, business_phone, business_address, upi_id, locale)
  on public.owner_workspaces to authenticated;

create policy "Owner reads workspace" on public.owner_workspaces
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "Owner creates workspace" on public.owner_workspaces
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Owner updates workspace" on public.owner_workspaces
  for update to authenticated using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
