-- Auth, roles and Row Level Security. ARCHITECTURE.md "Security and privacy".
-- Policy shape:
--   members (any role)            read CRM, Brain, outbound, pipeline
--   operators (admin, manager, campaigns, content)  write those
--   seller                        reads only own deals; writes activities and own deals
--   admin                         only role that reads cost data (spend_ledger, budgets, research_answers.cost)
--   leadership                    read-only
-- The service role (server-only key, worker, MCP server after its own role check) bypasses RLS.

-- Role helpers ----------------------------------------------------------------
create or replace function app.has_role(r text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = r)
$$;

create or replace function app.has_any_role(rs text[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = any(rs))
$$;

create or replace function app.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role <> 'contributor')
$$;

create or replace function app.is_operator() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_any_role(array['admin','manager','campaigns','content'])
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_role('admin')
$$;

-- Deals and billing are visible to everyone except sellers, who only see their own deals.
create or replace function app.sees_all_deals() returns boolean
language sql stable security definer set search_path = '' as $$
  select app.has_any_role(array['admin','manager','campaigns','leadership'])
$$;

grant usage on schema app to authenticated, service_role;
grant execute on all functions in schema app to authenticated, service_role;

-- Domain restriction (server-side, cannot be bypassed from the browser) ------
create or replace function app.enforce_allowed_domain() returns trigger
language plpgsql security definer set search_path = '' as $$
declare allowed text;
begin
  select allowed_email_domain into allowed from public.system_state limit 1;
  allowed := coalesce(allowed, 'indexnine.com');
  if new.email is null or lower(split_part(new.email, '@', 2)) <> lower(allowed) then
    raise exception 'Sign-in is limited to @% accounts', allowed using errcode = '42501';
  end if;
  return new;
end $$;

create trigger enforce_allowed_domain before insert on auth.users
  for each row execute function app.enforce_allowed_domain();

-- Profile on first sign-in.
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (user_id) do nothing;
  insert into public.events (actor, kind, ref_table, ref_id, data)
  values (new.id::text, 'user.signed_up', 'profiles', new.id, jsonb_build_object('email', new.email));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- Events: append-only ------------------------------------------------------------
create or replace function app.events_append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'events is append-only' using errcode = '42501';
end $$;

create trigger events_no_update before update or delete on public.events
  for each row execute function app.events_append_only();

-- Writes an event as the calling user. Used by the app for user actions.
create or replace function public.log_event(p_kind text, p_ref_table text default null, p_ref_id uuid default null, p_data jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare eid uuid;
begin
  if not app.is_member() then raise exception 'not allowed' using errcode = '42501'; end if;
  insert into public.events (actor, kind, ref_table, ref_id, data)
  values (auth.uid()::text, p_kind, p_ref_table, p_ref_id, coalesce(p_data, '{}'::jsonb))
  returning id into eid;
  return eid;
end $$;

-- Kill switch. Any member may turn it ON (safety first); only admin or manager may turn it OFF.
-- Every toggle is written to events. ARCHITECTURE.md "Kill switch".
create or replace function public.set_kill_switch(p_on boolean)
returns public.system_state language plpgsql security definer set search_path = '' as $$
declare s public.system_state; frozen int := 0;
begin
  if not app.is_member() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_on = false and not app.has_any_role(array['admin','manager']) then
    raise exception 'Only an admin or manager can turn the kill switch off' using errcode = '42501';
  end if;
  update public.system_state set kill_switch = p_on, set_by = auth.uid(), set_at = now()
    where singleton returning * into s;
  if p_on then
    -- Queued sends freeze. Already-sent messages cannot be recalled.
    update public.touches set status = 'frozen' where status = 'queued';
    get diagnostics frozen = row_count;
  end if;
  insert into public.events (actor, kind, ref_table, ref_id, data)
  values (auth.uid()::text, case when p_on then 'kill_switch.on' else 'kill_switch.off' end,
          'system_state', s.id, jsonb_build_object('frozen_touches', frozen));
  return s;
end $$;

grant execute on function public.log_event(text, text, uuid, jsonb) to authenticated;
grant execute on function public.set_kill_switch(boolean) to authenticated;
revoke execute on function public.set_kill_switch(boolean) from anon, public;
revoke execute on function public.log_event(text, text, uuid, jsonb) from anon, public;

-- Enable RLS on every public table ---------------------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon', t.tablename);
  end loop;
end $$;

-- Generic policy builders ---------------------------------------------------------
-- members read, operators write
do $$
declare t text;
begin
  foreach t in array array[
    'offers','proof_items','icp_segments','personas','competitors','voice_profiles','embeddings',
    'accounts','account_locks','people','lists','list_members','suppressions','partners','referrals',
    'mailboxes','campaigns','research_recipes','campaign_accounts','research_answers','signals','gate_results',
    'sequences','sequence_steps','sequence_enrollments',
    'plays','play_steps','artifacts','artifact_versions','citations','guard_runs','approvals','touches','replies',
    'eval_cases','eval_runs'
  ] loop
    execute format('create policy "%1$s: members read" on public.%1$I for select to authenticated using (app.is_member())', t);
    execute format('create policy "%1$s: operators insert" on public.%1$I for insert to authenticated with check (app.is_operator())', t);
    execute format('create policy "%1$s: operators update" on public.%1$I for update to authenticated using (app.is_operator()) with check (app.is_operator())', t);
    execute format('create policy "%1$s: operators delete" on public.%1$I for delete to authenticated using (app.is_operator())', t);
  end loop;
end $$;

-- Identity -----------------------------------------------------------------------
create policy "profiles: members read" on public.profiles for select to authenticated using (app.is_member() or user_id = auth.uid());
create policy "profiles: self update" on public.profiles for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "profiles: admin write" on public.profiles for all to authenticated using (app.is_admin()) with check (app.is_admin());

create policy "user_roles: read own or admin" on public.user_roles for select to authenticated using (user_id = auth.uid() or app.is_admin());
create policy "user_roles: admin write" on public.user_roles for all to authenticated using (app.is_admin()) with check (app.is_admin());

create policy "delegations: involved or admin read" on public.delegations for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid() or app.is_admin());
create policy "delegations: owner write" on public.delegations for all to authenticated
  using (from_user = auth.uid() or app.is_admin()) with check (from_user = auth.uid() or app.is_admin());

-- Deals: sellers see and edit only their own -------------------------------------
create policy "deals: read" on public.deals for select to authenticated
  using (app.sees_all_deals() or (app.has_role('seller') and owner_user_id = auth.uid()));
create policy "deals: insert" on public.deals for insert to authenticated
  with check (app.is_operator() or (app.has_role('seller') and owner_user_id = auth.uid()));
create policy "deals: update" on public.deals for update to authenticated
  using (app.is_operator() or (app.has_role('seller') and owner_user_id = auth.uid()))
  with check (app.is_operator() or (app.has_role('seller') and owner_user_id = auth.uid()));
create policy "deals: delete" on public.deals for delete to authenticated using (app.has_any_role(array['admin','manager']));

-- Billing: not for sellers -------------------------------------------------------
create policy "billing: read" on public.billing_records for select to authenticated using (app.sees_all_deals());
create policy "billing: admin write" on public.billing_records for all to authenticated using (app.is_admin()) with check (app.is_admin());

-- Activities: members read; members except leadership write (sellers log their notes) -------
create policy "activities: members read" on public.activities for select to authenticated using (app.is_member());
create policy "activities: write" on public.activities for insert to authenticated
  with check (app.is_operator() or app.has_role('seller'));
create policy "activities: update" on public.activities for update to authenticated
  using (app.is_operator()) with check (app.is_operator());

-- Cost data: admin only -----------------------------------------------------------
create policy "spend_ledger: admin read" on public.spend_ledger for select to authenticated using (app.is_admin());
create policy "budgets: admin read" on public.budgets for select to authenticated using (app.is_admin());
create policy "budgets: admin write" on public.budgets for all to authenticated using (app.is_admin()) with check (app.is_admin());
-- research_answers.cost is hidden from every browser session by column grant; Admin reads it server-side.
revoke select on public.research_answers from authenticated;
grant select (id, account_id, campaign_id, question_key, value, quote, source_url, confidence, retrieved_at,
              expires_at, status, author, overridden_by, overridden_at, reviewed_by, is_synthetic, created_at, updated_at)
  on public.research_answers to authenticated;

-- Platform ------------------------------------------------------------------------
create policy "jobs: operators read" on public.jobs for select to authenticated using (app.is_operator());
create policy "jobs: operators insert" on public.jobs for insert to authenticated with check (app.is_operator());

create policy "autonomy: members read" on public.autonomy_settings for select to authenticated using (app.is_member());
create policy "autonomy: admin write" on public.autonomy_settings for all to authenticated using (app.is_admin()) with check (app.is_admin());

create policy "system_state: members read" on public.system_state for select to authenticated using (app.is_member());
-- No update policy: changes go through set_kill_switch().

create policy "events: members read" on public.events for select to authenticated using (app.is_member());
-- No insert policy for browsers: writes go through log_event() or the service role.
