create table public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  requested_at timestamptz not null default clock_timestamp(),
  state text not null default 'requested' check (state in ('requested','verified','completed','withdrawn','declined')),
  updated_at timestamptz not null default clock_timestamp()
);

create unique index account_deletion_open_request
  on public.account_deletion_requests (owner_id) where state in ('requested','verified');

alter table public.account_deletion_requests enable row level security;
revoke all on public.account_deletion_requests from public,anon,authenticated;
grant select on public.account_deletion_requests to authenticated;
create policy read_own_deletion_requests on public.account_deletion_requests for select to authenticated
  using (owner_id = (select auth.uid()));

create table automation.account_deletion_audit (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.account_deletion_requests(id) deferrable initially deferred,
  from_state text,
  to_state text not null,
  recorded_at timestamptz not null default clock_timestamp()
);
revoke all on automation.account_deletion_audit from public,anon,authenticated;

create function automation.audit_account_deletion()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.state is distinct from old.state then
    insert into automation.account_deletion_audit (request_id,from_state,to_state)
    values (new.id,case when tg_op = 'UPDATE' then old.state end,new.state);
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function automation.audit_account_deletion() from public,anon,authenticated;
create trigger audit_account_deletion before insert or update of state
on public.account_deletion_requests for each row execute function automation.audit_account_deletion();

create function public.request_account_deletion()
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_id uuid;
begin
  if v_owner is null then raise exception 'Sign in required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_owner::text,27));
  select id into v_id from public.account_deletion_requests
    where owner_id = v_owner and state in ('requested','verified');
  if v_id is null then
    insert into public.account_deletion_requests(owner_id) values (v_owner) returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.request_account_deletion() from public,anon,authenticated;
grant execute on function public.request_account_deletion() to authenticated;
