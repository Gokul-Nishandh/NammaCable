-- Run once on the hosted project as the database administrator.
create extension if not exists pg_cron with schema pg_catalog;

do $$
declare
  zone text := coalesce(current_setting('cron.timezone', true), 'GMT');
  schedule text;
begin
  schedule := case zone
    when 'UTC' then '30 18 * * *'
    when 'GMT' then '30 18 * * *'
    when 'Etc/UTC' then '30 18 * * *'
    when 'Asia/Kolkata' then '0 0 * * *'
  end;
  if schedule is null then
    raise exception 'Configure a midnight India-time schedule for cron zone %', zone;
  end if;
  perform cron.schedule('nammacable-monthly-billing', schedule, 'select public.run_scheduled_billing()');
end;
$$;
