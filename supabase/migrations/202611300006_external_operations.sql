create table public.external_integration_settings (
  owner_id uuid primary key default auth.uid() references public.owner_workspaces(owner_id),
  portal_url text check (length(portal_url) <= 2048 and
    portal_url ~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*(:[0-9]+)?([/?#][^[:space:]]*)?$')
);

create table public.external_operation_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.owner_workspaces(owner_id),
  customer_id uuid,
  action text not null check (action in ('copy_box_number', 'open_portal')),
  recorded_at timestamptz not null default clock_timestamp(),
  foreign key (owner_id, customer_id) references public.customers,
  check (action <> 'copy_box_number' or customer_id is not null)
);

create index external_operation_history_owner_time
  on public.external_operation_history (owner_id, recorded_at desc);

alter table public.external_integration_settings enable row level security;
alter table public.external_operation_history enable row level security;
revoke all on public.external_integration_settings, public.external_operation_history from public, anon, authenticated;
grant select on public.external_integration_settings, public.external_operation_history to authenticated;
grant insert (portal_url), update (portal_url) on public.external_integration_settings to authenticated;
grant insert (customer_id, action) on public.external_operation_history to authenticated;

create policy own_integration on public.external_integration_settings for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy read_own_external_history on public.external_operation_history for select to authenticated
  using (owner_id = (select auth.uid()));
create policy record_own_external_history on public.external_operation_history for insert to authenticated
  with check (owner_id = (select auth.uid()));
