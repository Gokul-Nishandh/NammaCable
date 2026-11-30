\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
do $$
declare
  request_id uuid := public.request_account_deletion();
begin
  if request_id is null or request_id <> public.request_account_deletion()
    or (select count(*) from public.account_deletion_requests) <> 1 then
    raise exception 'Deletion request was not idempotent';
  end if;
end;
$$;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  if exists (select 1 from public.account_deletion_requests) then
    raise exception 'Deletion request leaked across tenants';
  end if;
end;
$$;
reset role;
set constraints all immediate;
do $$
begin
  if (select count(*) from automation.account_deletion_audit where to_state = 'requested') <> 1 then
    raise exception 'Deletion audit missing or duplicated';
  end if;
end;
$$;
rollback;
