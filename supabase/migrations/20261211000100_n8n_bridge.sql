-- n8n bridge (docs/phases/PHASE_N8N_BRIDGE.md section 5; DECISIONS D64 to D70).
-- Rows pushed by n8n are REAL prospect data: they carry an external reference and are fenced from the Gemini free tier.

-- External references (n8n keys) -----------------------------------------------------------------
alter table public.accounts add column external_ref text;   -- n8n: account domain
alter table public.people add column external_ref text;     -- n8n: Apollo person id
alter table public.artifacts add column external_ref text;  -- n8n: '<sequenceKey>:<step>' (email 1..3) or '<sequenceKey>:li<n>' (LinkedIn)
create unique index accounts_external_ref_uniq on public.accounts(external_ref) where external_ref is not null;
create unique index people_external_ref_uniq on public.people(external_ref) where external_ref is not null;
create unique index artifacts_external_ref_uniq on public.artifacts(external_ref) where external_ref is not null;

-- n8n's own rule-check findings for a draft, shown beside the guard results in the Inbox (internal only).
alter table public.artifacts add column external_notes text;

-- 'automation' author for drafts written outside the app by a workflow (n8n).
alter table public.artifacts drop constraint artifacts_author_kind_check;
alter table public.artifacts add constraint artifacts_author_kind_check check (author_kind in ('agent','claude','user','automation'));

-- Per-person LinkedIn note text for a manual LinkedIn task (D6: never automated; copy-and-open only).
alter table public.artifacts drop constraint artifacts_kind_check;
alter table public.artifacts add constraint artifacts_kind_check check (kind in ('email','post','brief','preread','recap','linkedin_note'));

-- Incumbent vendor: internal only, readable by admin, manager and campaigns (owner decision Q3, 9 Dec) ------------
create policy "research_answers: incumbent vendor for outbound operators only" on public.research_answers
  as restrictive for all to authenticated
  using (question_key <> 'incumbent_vendor' or app.has_any_role(array['admin','manager','campaigns']))
  with check (question_key <> 'incumbent_vendor' or app.has_any_role(array['admin','manager','campaigns']));

-- Real-data fence ----------------------------------------------------------------------------------
-- An account is real (n8n-origin) when source = 'n8n' or it carries an external_ref. Everything hanging off it is real
-- too. `public.real_data(<table>)` is a PostgREST computed field: Ask's read layer filters `real_data=eq.false` on every
-- table it reads (lib/ask/read-db.ts) unless GEMINI_PAID=true. Security definer so the answer never depends on the
-- caller's RLS; it only returns a boolean.
create or replace function app.real_account_id(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select coalesce(x.source = 'n8n', false) or x.external_ref is not null from public.accounts x where x.id = a), false)
$$;

create or replace function app.real_person_id(p uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select x.external_ref is not null or app.real_account_id(x.account_id) from public.people x where x.id = p), false)
$$;

create or replace function app.real_artifact_id(a uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select x.external_ref is not null or app.real_account_id(x.account_id) or app.real_person_id(x.person_id) from public.artifacts x where x.id = a), false)
$$;

create or replace function app.real_version_id(v uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app.real_artifact_id(x.artifact_id) from public.artifact_versions x where x.id = v), false)
$$;

create or replace function app.real_touch_id(t uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select app.real_artifact_id(x.artifact_id) from public.touches x where x.id = t), false)
$$;

/** Text that should hold a uuid (jobs payload, events data): false unless it is a uuid of a real account/artifact/touch. */
create or replace function app.real_ref_text(kind text, v text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when v is null or not pg_input_is_valid(v, 'uuid') then false
    when kind = 'account' then app.real_account_id(v::uuid)
    when kind = 'artifact' then app.real_artifact_id(v::uuid)
    when kind = 'touch' then app.real_touch_id(v::uuid)
    when kind = 'person' then app.real_person_id(v::uuid)
    else false end
$$;

create or replace function app.real_job(j public.jobs) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(j.kind like 'n8n.%', false)
    or app.real_ref_text('account', j.payload->>'accountId')
    or app.real_ref_text('artifact', j.payload->>'artifactId')
    or app.real_ref_text('touch', j.payload->>'touchId')
    or coalesce((select bool_or(app.real_ref_text('artifact', x)) from jsonb_array_elements_text(case when jsonb_typeof(j.payload->'artifactIds') = 'array' then j.payload->'artifactIds' else '[]'::jsonb end) x), false)
$$;

grant execute on function app.real_account_id(uuid), app.real_person_id(uuid), app.real_artifact_id(uuid), app.real_version_id(uuid),
  app.real_touch_id(uuid), app.real_ref_text(text, text), app.real_job(public.jobs) to authenticated, service_role;

create or replace function public.real_data(public.accounts) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.id) $$;
create or replace function public.real_data(public.people) returns boolean language sql stable set search_path = '' as $$ select app.real_person_id($1.id) $$;
create or replace function public.real_data(public.account_locks) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) $$;
create or replace function public.real_data(public.deals) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) $$;
create or replace function public.real_data(public.activities) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) or app.real_person_id($1.person_id) $$;
create or replace function public.real_data(public.referrals) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) or app.real_person_id($1.person_id) $$;
create or replace function public.real_data(public.campaign_accounts) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) $$;
create or replace function public.real_data(public.research_answers) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) $$;
create or replace function public.real_data(public.gate_results) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) $$;
create or replace function public.real_data(public.signals) returns boolean language sql stable set search_path = '' as $$ select app.real_account_id($1.account_id) $$;
create or replace function public.real_data(public.artifacts) returns boolean language sql stable set search_path = '' as $$ select app.real_artifact_id($1.id) $$;
create or replace function public.real_data(public.artifact_versions) returns boolean language sql stable set search_path = '' as $$ select app.real_artifact_id($1.artifact_id) $$;
create or replace function public.real_data(public.citations) returns boolean language sql stable set search_path = '' as $$ select app.real_version_id($1.artifact_version_id) $$;
create or replace function public.real_data(public.guard_runs) returns boolean language sql stable set search_path = '' as $$ select app.real_version_id($1.artifact_version_id) $$;
create or replace function public.real_data(public.approvals) returns boolean language sql stable set search_path = '' as $$ select app.real_artifact_id($1.artifact_id) $$;
create or replace function public.real_data(public.touches) returns boolean language sql stable set search_path = '' as $$ select app.real_artifact_id($1.artifact_id) $$;
create or replace function public.real_data(public.replies) returns boolean language sql stable set search_path = '' as $$ select app.real_touch_id($1.touch_id) $$;
create or replace function public.real_data(public.sequence_enrollments) returns boolean language sql stable set search_path = '' as $$ select app.real_person_id($1.person_id) $$;
create or replace function public.real_data(public.jobs) returns boolean language sql stable set search_path = '' as $$ select app.real_job($1) $$;
create or replace function public.real_data(public.events) returns boolean language sql stable set search_path = '' as $$
  select coalesce($1.kind like 'n8n.%', false)
    or case $1.ref_table
      when 'accounts' then app.real_account_id($1.ref_id)
      when 'people' then app.real_person_id($1.ref_id)
      when 'artifacts' then app.real_artifact_id($1.ref_id)
      when 'touches' then app.real_touch_id($1.ref_id)
      when 'replies' then coalesce((select app.real_touch_id(r.touch_id) from public.replies r where r.id = $1.ref_id), false)
      when 'jobs' then coalesce((select app.real_job(j) from public.jobs j where j.id = $1.ref_id), false)
      else false end
    or app.real_ref_text('account', $1.data->>'account_id')
    or app.real_ref_text('artifact', $1.data->>'artifact_id')
$$;
