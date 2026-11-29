-- Job queue helpers (DECISIONS D2). The worker claims ready jobs atomically; crashed jobs are reclaimed after max runtime.
create or replace function public.claim_jobs(p_limit int default 5, p_max_runtime_seconds int default 240)
returns setof public.jobs language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.system_state where kill_switch or jobs_paused) then
    return;
  end if;
  return query
  update public.jobs j set status = 'running', locked_at = now(), attempts = j.attempts + 1
  where j.id in (
    select id from public.jobs
    where (status = 'queued' and run_after <= now())
       or (status = 'running' and locked_at < now() - make_interval(secs => p_max_runtime_seconds))
    order by run_after
    limit p_limit
    for update skip locked
  )
  returning j.*;
end $$;
revoke execute on function public.claim_jobs(int, int) from public, anon, authenticated;
grant execute on function public.claim_jobs(int, int) to service_role;

-- Resume after an admin raises a budget.
create or replace function public.resume_jobs()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_admin() then raise exception 'Only an admin can resume jobs' using errcode = '42501'; end if;
  update public.system_state set jobs_paused = false, jobs_paused_reason = null where singleton;
  update public.jobs set status = 'queued' where status = 'paused';
  insert into public.events (actor, kind, data) values (auth.uid()::text, 'jobs.resumed', '{}'::jsonb);
end $$;
grant execute on function public.resume_jobs() to authenticated;
