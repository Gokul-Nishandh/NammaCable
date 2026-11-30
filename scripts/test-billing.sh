#!/usr/bin/env bash
set -euo pipefail

: "${DATABASE_URL:?Set DATABASE_URL to a disposable migrated database with admin access}"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

db() {
  psql "$DATABASE_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"
}

as_owner() {
  printf '%s\n' "set role authenticated;" "set request.jwt.claim.sub = '$1';"
}

owner=10000000-0000-4000-8000-000000000001
other=10000000-0000-4000-8000-000000000002
request=20000000-0000-4000-8000-000000000001
second=20000000-0000-4000-8000-000000000002
third=20000000-0000-4000-8000-000000000003

db <<SQL
insert into auth.users (id) values ('$owner'), ('$other');
insert into public.owner_workspaces (owner_id, operator_name, network_name)
  values ('$owner', 'First owner', 'First network'), ('$other', 'Other owner', 'Other network');
SQL

customer=$( { as_owner "$owner"; printf '%s\n' "insert into public.customers (customer_number, display_name) values (1, 'Test customer') returning id;"; } | db)
owner_sql() {
  { as_owner "$owner"; printf '%s\n' "$1"; } | db
}

bill=$(owner_sql "select public.create_monthly_bill('$customer', '2024-12-01',
  '[{\"description\":\"Plan\",\"amount_paise\":8000},{\"description\":\"Box\",\"amount_paise\":2000}]');")
january=$(owner_sql "select public.create_monthly_bill('$customer', '2025-01-01',
  '[{\"description\":\"Plan\",\"amount_paise\":12000}]');")
retry_bill=$(owner_sql "select public.create_monthly_bill('$customer', '2024-12-01',
  '[{\"description\":\"New price\",\"amount_paise\":12000}]');")
[[ "$retry_bill" == "$bill" ]]

first_payment="select public.record_payment('$customer', '$request', 6000, 'upi',
  jsonb_build_object('$bill', 6000), 'UPI123');"

# Keep the first transaction open while both competing clients reach the lock.
# A SQL file works with native Windows psql as well as Unix psql.
{
  as_owner "$owner"
  printf '%s\n' "set application_name = 'nammacable_billing_first';" "begin;" "$first_payment"
  printf '%s\n' "do \$\$ begin perform pg_sleep(8); end; \$\$;" "commit;"
} > "$scratch/transaction.sql"
db -f "$scratch/transaction.sql" > "$scratch/first" &
first_pid=$!

wait_for_count() {
  local query=$1 expected=$2
  for ((attempt = 0; attempt < 100; attempt++)); do
    [[ "$(db -c "$query")" == "$expected" ]] && return 0
    sleep 0.05
  done
  printf 'Timed out waiting for PostgreSQL session state\n' >&2
  return 1
}

wait_for_count "select count(*) from pg_stat_activity where application_name = 'nammacable_billing_first'
  and wait_event = 'PgSleep'" 1

owner_sql "set application_name = 'nammacable_billing_retry'; $first_payment" > "$scratch/retry" &
retry_pid=$!
owner_sql "set application_name = 'nammacable_billing_competing';
  select public.record_payment('$customer', '$second', 6000, 'cash', jsonb_build_object('$bill', 6000));"   > "$scratch/competing" 2> "$scratch/competing-error" &
competing_pid=$!

wait_for_count "select count(*) from pg_stat_activity
  where application_name in ('nammacable_billing_retry', 'nammacable_billing_competing') and wait_event_type = 'Lock'" 2
wait "$first_pid"
wait "$retry_pid"
if wait "$competing_pid"; then
  printf 'Competing payment unexpectedly succeeded\n' >&2
  exit 1
fi
grep -q 'Allocation exceeds the outstanding balance' "$scratch/competing-error"
cmp "$scratch/first" "$scratch/retry"
receipt=$(cat "$scratch/first")

owner_sql "
do \$\$
declare
  payment uuid;
begin
  if (select count(*) from public.payments) <> 1
    or (select count(*) from public.payment_allocations) <> 1
    or (select count(*) from public.receipts) <> 1 then
    raise exception 'Concurrent writes left an incorrect ledger';
  end if;
  if not exists (select 1 from public.receipts where id = '$receipt'
      and network_name = 'First network' and customer_number = 1) then
    raise exception 'Missing receipt snapshot';
  end if;
  if not exists (select 1 from public.billing_balances where id = '$bill' and status = 'partial'
      and outstanding_paise = 4000 and total_paise = 10000)
    or (select sum(amount_paise) from public.bill_items where bill_id = '$bill') <> 10000 then
    raise exception 'Wrong partial balance or bill snapshot';
  end if;

  begin
    perform public.record_payment('$customer', '$request', 6000, 'cash', jsonb_build_object('$bill', 6000));
    raise exception 'Changed idempotent request succeeded';
  exception when unique_violation then null;
  end;

  perform public.record_payment('$customer', '$second', 16000, 'cash',
    jsonb_build_object('$bill', 4000, '$january', 12000));
  if (select count(*) from public.billing_balances where status = 'paid') <> 2 then
    raise exception 'Multi-month payment failed';
  end if;

  select payment_id into strict payment from public.receipts where id = '$receipt';
  perform public.reverse_payment(payment, '$third', 'Recorded in error');
  perform public.reverse_payment(payment, '$third', 'Recorded in error');
  if (select count(*) from public.payment_reversals) <> 1
    or (select count(*) from public.receipts) <> 2
    or (select sum(net_paise) from public.collection_entries) <> 16000
    or not exists (select 1 from public.billing_balances where id = '$bill' and outstanding_paise = 6000) then
    raise exception 'Reversal failed to restore the balance or retain the receipt';
  end if;

  begin
    update public.payments set method = 'cash' where id = payment;
    raise exception 'Direct ledger mutation succeeded';
  exception when insufficient_privilege then null;
  end;
end;
\$\$;
"

{ as_owner "$other"; cat <<SQL
do \$\$
begin
  if exists (select 1 from public.billing_balances)
    or exists (select 1 from public.collection_entries)
    or exists (select 1 from public.receipts) then
    raise exception 'Cross-owner data exposure';
  end if;
  begin
    perform public.record_payment('$customer', '$request', 1000, 'cash', jsonb_build_object('$bill', 1000));
    raise exception 'Cross-owner write succeeded';
  exception when no_data_found then null;
  end;
end;
\$\$;
SQL
} | db

owner_sql "
do \$\$
declare
  current_bill uuid;
  totals record;
begin
  update public.customers set monthly_fee_paise = 25000 where id = '$customer';
  insert into public.customers (customer_number, display_name, monthly_fee_paise)
    values (2, 'Inactive customer', 20000), (3, 'Fee pending', null);
  update public.customers set active = false where customer_number = 2;

  if public.generate_current_month_bills() <> 1 or public.generate_current_month_bills() <> 0 then
    raise exception 'Bulk generation did not skip ineligible customers or rerun safely';
  end if;
  select id into current_bill from public.monthly_bills
    where customer_id = '$customer'
      and billing_month = date_trunc('month', statement_timestamp() at time zone 'Asia/Kolkata')::date;
  update public.customers set monthly_fee_paise = 30000 where id = '$customer';
  perform public.generate_current_month_bills();
  if (select amount_paise from public.bill_items where bill_id = current_bill) <> 25000 then
    raise exception 'Bulk generation changed the original monthly fee';
  end if;

  select * into totals from public.collection_summary();
  if totals.received_paise <> 16000 or totals.billed_paise <> 25000 or totals.allocated_paise <> 0
    or totals.pending_paise <> 31000 or totals.active_customers <> 2 then
    raise exception 'Collection summary does not reconcile';
  end if;
end;
\$\$;
"

printf 'Billing integration tests passed\n'
