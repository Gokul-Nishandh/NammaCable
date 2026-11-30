create table automation.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.owner_workspaces(owner_id),
  kind text not null,
  deduplication_key text not null,
  payload jsonb not null default '{}',
  state text not null default 'queued'
    check (state in ('queued', 'leased', 'dispatching', 'succeeded', 'failed', 'uncertain', 'cancelled')),
  available_at timestamptz not null default now(),
  attempts integer not null default 0 check (attempts between 0 and 5),
  lease_token uuid,
  lease_expires_at timestamptz,
  unique (owner_id, kind, deduplication_key),
  check ((state in ('leased', 'dispatching')) = (lease_token is not null and lease_expires_at is not null))
);

create index jobs_pending on automation.jobs (available_at, id) where state = 'queued';
create index jobs_expiring on automation.jobs (lease_expires_at, id) where state in ('leased', 'dispatching');

create table automation.job_execution_logs (
  id bigint generated always as identity primary key,
  job_id uuid not null references automation.jobs(id),
  attempt integer not null,
  event text not null,
  recorded_at timestamptz not null default clock_timestamp()
);

create function automation.claim_jobs(p_limit integer)
returns setof automation.jobs language plpgsql set search_path = '' as $$
begin
  with expired as (
    select id from automation.jobs
    where state in ('leased', 'dispatching') and lease_expires_at <= now()
    order by lease_expires_at, id limit 100 for update skip locked
  ), reclaimed as (
    update automation.jobs j
    set state = case when j.state = 'dispatching' then 'uncertain'
                     when j.attempts = 5 then 'failed' else 'queued' end,
        lease_token = null, lease_expires_at = null,
        available_at = now() + make_interval(secs => 30 * (1 << j.attempts))
    from expired where j.id = expired.id
    returning j.id, j.attempts, j.state
  )
  insert into automation.job_execution_logs (job_id, attempt, event)
  select id, attempts, state from reclaimed;

  return query
  with pending as (
    select id from automation.jobs where state = 'queued' and available_at <= now()
    order by available_at, id limit least(50, greatest(0, p_limit))
    for update skip locked
  ), claimed as (
    update automation.jobs j
    set state = 'leased', attempts = j.attempts + 1,
        lease_token = gen_random_uuid(), lease_expires_at = now() + interval '2 minutes'
    from pending where j.id = pending.id returning j.*
  ), logged as (
    insert into automation.job_execution_logs (job_id, attempt, event)
    select id, attempts, 'leased' from claimed
  )
  select * from claimed;
end;
$$;

create function automation.transition_job(p_id uuid, p_lease uuid, p_state text)
returns boolean language plpgsql set search_path = '' as $$
declare
  v_attempt integer;
  v_state text;
begin
  update automation.jobs j
  set state = case when p_state = 'queued' and j.attempts = 5 then 'failed' else p_state end,
      lease_token = case when p_state = 'dispatching' then p_lease end,
      lease_expires_at = case when p_state = 'dispatching' then now() + interval '2 minutes' end,
      available_at = case when p_state = 'queued' then now() + make_interval(secs => 30 * (1 << j.attempts))
                          else j.available_at end
  where j.id = p_id and j.lease_token = p_lease and j.lease_expires_at > now()
    and ((j.state = 'leased' and p_state in ('dispatching', 'queued', 'failed', 'cancelled', 'succeeded'))
      or (j.state = 'dispatching' and p_state in ('succeeded', 'uncertain', 'failed')))
  returning attempts, state into v_attempt, v_state;
  if not found then return false; end if;

  insert into automation.job_execution_logs (job_id, attempt, event) values (p_id, v_attempt, v_state);
  return true;
end;
$$;

revoke all on all tables in schema automation from public, anon, authenticated;
revoke all on function automation.claim_jobs(integer), automation.transition_job(uuid, uuid, text)
  from public, anon, authenticated;
