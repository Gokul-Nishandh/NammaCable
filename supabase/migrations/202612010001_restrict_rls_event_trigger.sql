-- Supabase projects may include this event trigger to enable RLS on new tables.
-- The trigger continues to run through PostgreSQL after direct grants are removed.
do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_proc
    where oid = pg_catalog.to_regprocedure('public.rls_auto_enable()')
      and prorettype = 'pg_catalog.event_trigger'::regtype
  ) then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
