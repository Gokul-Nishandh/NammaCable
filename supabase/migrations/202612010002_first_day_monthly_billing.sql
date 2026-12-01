-- Existing workspaces and new accounts use the shared monthly billing scheduler.
alter table public.billing_settings alter column enabled set default true;

insert into public.billing_settings (owner_id, enabled, billing_day)
select owner_id, true, 1 from public.owner_workspaces
on conflict (owner_id) do update set enabled = true, billing_day = 1
where not billing_settings.enabled or billing_settings.billing_day <> 1;

create function automation.set_up_monthly_billing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.billing_settings (owner_id, enabled, billing_day)
    values (new.owner_id, true, 1)
    on conflict (owner_id) do nothing;
  return new;
end;
$$;

revoke all on function automation.set_up_monthly_billing() from public, anon, authenticated;

create trigger set_up_monthly_billing
after insert on public.owner_workspaces
for each row execute function automation.set_up_monthly_billing();

create function public.collection_group_balances()
returns table (group_name text, customer_count bigint, outstanding_paise bigint)
language sql stable security invoker set search_path = '' as $$
  select c.route_group, count(distinct c.id), sum(b.outstanding_paise)::bigint
  from public.customers c
  join public.billing_balances b on b.owner_id = c.owner_id and b.customer_id = c.id
  where c.owner_id = (select auth.uid()) and c.active and b.outstanding_paise > 0
  group by c.route_group;
$$;
revoke all on function public.collection_group_balances() from public, anon, authenticated;
grant execute on function public.collection_group_balances() to authenticated;
