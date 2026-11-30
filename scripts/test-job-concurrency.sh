#!/usr/bin/env bash
set -euo pipefail
: "${DATABASE_URL:?Use a disposable migrated database with billing fixtures}"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

db() { psql "$DATABASE_URL" -X -qAt -v ON_ERROR_STOP=1 "$@"; }
job=$(db -c "insert into automation.jobs (owner_id,kind,deduplication_key)
  values ('10000000-0000-4000-8000-000000000001','concurrency_test',gen_random_uuid()::text)
  returning id")

db -c "select id from automation.claim_jobs(1)" > "$scratch/first" &
first=$!
db -c "select id from automation.claim_jobs(1)" > "$scratch/second" &
second=$!
wait "$first"
wait "$second"
count=$(cat "$scratch/first" "$scratch/second" | tr -d '\r' | grep -xc "$job")
[[ "$count" == 1 ]]
[[ "$(db -c "select attempts from automation.jobs where id = '$job'")" == 1 ]]
db -c "delete from automation.job_execution_logs where job_id = '$job'; delete from automation.jobs where id = '$job'"
printf 'Concurrent job claim test passed\n'
