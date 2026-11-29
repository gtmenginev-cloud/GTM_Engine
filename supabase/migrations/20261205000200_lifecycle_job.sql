-- Wrapper so the worker (service role) can run the daily lifecycle recompute through PostgREST.
create or replace function public.recompute_lifecycles_job()
returns jsonb language sql security definer set search_path = '' as $$ select app.recompute_lifecycles(180) $$;
revoke execute on function public.recompute_lifecycles_job() from public, anon, authenticated;
grant execute on function public.recompute_lifecycles_job() to service_role;
