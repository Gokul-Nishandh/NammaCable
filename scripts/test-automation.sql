\set ON_ERROR_STOP on
begin;
set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

insert into public.billing_settings (enabled, billing_day) values (true, 1)
on conflict (owner_id) do update set billing_day = excluded.billing_day;
insert into public.customers (customer_number, display_name, monthly_fee_paise)
values (77, 'Scheduled test customer', 24000);
insert into public.external_integration_settings (portal_url) values ('https://portal.example.test/');
insert into public.external_operation_history (customer_id, action)
select id, 'copy_box_number' from public.customers where customer_number = 77;

set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000002';
do $$
begin
  if exists (select 1 from public.external_integration_settings)
    or exists (select 1 from public.external_operation_history)
    or exists (select 1 from public.billing_settings where owner_id <> auth.uid())
    or exists (select 1 from public.customer_billing_history)
    or has_function_privilege(current_user, 'public.run_scheduled_billing()', 'execute')
    or has_schema_privilege(current_user, 'automation', 'usage') then
    raise exception 'Owner isolation or privileged execute failed';
  end if;
end;
$$;

reset role;
update public.billing_settings set enabled = false where owner_id = '10000000-0000-4000-8000-000000000002';
set local role service_role;
set local request.jwt.claim.sub = '';
do $$
begin
  if public.run_scheduled_billing() <> 1 or public.run_scheduled_billing() <> 0 then
    raise exception 'Scheduled run did not deduplicate';
  end if;
end;
$$;

set local role authenticated;
set local request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';
update public.customers set monthly_fee_paise = 35000 where customer_number = 77;
do $$
begin
  if public.generate_current_month_bills() <> 0 or not exists (
    select 1 from public.bill_items i join public.monthly_bills b
      on (b.owner_id,b.id) = (i.owner_id,i.bill_id)
    join public.customers c on (c.owner_id,c.id) = (b.owner_id,b.customer_id)
    where c.customer_number = 77 and i.amount_paise = 24000
  ) or (select count(*) from public.customer_billing_history h join public.customers c
    on (c.owner_id,c.id) = (h.owner_id,h.customer_id) where c.customer_number = 77) <> 2 then
    raise exception 'Original bill price or customer price history was lost';
  end if;
end;
$$;

reset role;
do $$
declare
  v_job automation.jobs;
begin
  insert into automation.jobs (owner_id, kind, deduplication_key)
  values ('10000000-0000-4000-8000-000000000001', 'test', 'duplicate');
  insert into automation.jobs (owner_id, kind, deduplication_key)
  values ('10000000-0000-4000-8000-000000000001', 'test', 'duplicate') on conflict do nothing;
  select * into strict v_job from automation.claim_jobs(10);
  if exists (select 1 from automation.claim_jobs(10))
    or automation.transition_job(v_job.id, gen_random_uuid(), 'dispatching')
    or not automation.transition_job(v_job.id, v_job.lease_token, 'dispatching') then
    raise exception 'Lease protection or deduplication failed';
  end if;
  update automation.jobs set lease_expires_at = now() - interval '1 second' where id = v_job.id;
  if exists (select 1 from automation.claim_jobs(10)) then
    raise exception 'Uncertain dispatch was leased again';
  end if;
  if not exists (select 1 from automation.jobs where id = v_job.id and state = 'uncertain') then
    raise exception 'Uncertain dispatch was rescheduled';
  end if;
end;
$$;
rollback;
