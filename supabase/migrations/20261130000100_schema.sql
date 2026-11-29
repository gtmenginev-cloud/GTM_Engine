-- GTM Engine schema. Source of truth: docs/DATA_MODEL.md.
-- Every table: id uuid, created_at, updated_at. RLS is enabled in the next migration.
-- Enumerations are text + CHECK so they can evolve without type migrations.

create extension if not exists "pgcrypto" with schema extensions;
create extension if not exists "vector" with schema extensions;

create schema if not exists app;

-- updated_at maintenance ------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- =============================================================================
-- Identity and access
-- =============================================================================
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text,
  email text not null,
  title text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','manager','campaigns','content','design','seller','leadership','contributor')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, role)
);

create table public.delegations (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  scope text not null,                         -- e.g. 'approve:outbound:step1'
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- Brain
-- =============================================================================
create table public.offers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                   -- A1..B3; DB only, never shown in UI
  name text not null,                          -- shown in UI (PRODUCT.md, pending confirmation D17)
  family text not null,
  buyer_trigger text,
  owner_user_id uuid references auth.users(id) on delete set null,
  active boolean not null default true,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.proof_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                   -- e.g. PV-A4-01
  offer_id uuid references public.offers(id) on delete set null,
  result_text text not null,
  metric text,
  baseline text,
  anon_descriptor text not null,               -- "a global workforce company"
  client_name text,                            -- only shown when naming = 'named'
  naming text not null default 'anonymized' check (naming in ('named','anonymized','internal_only')),
  source_url text,
  confidence int not null default 80 check (confidence between 0 and 100),
  verified_at timestamptz,
  expires_at timestamptz,
  status text not null default 'draft' check (status in ('draft','active','stale','conflicted','retired')),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.icp_segments (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers(id) on delete cascade,
  name text not null,
  rules jsonb not null default '{}'::jsonb,    -- industry, size, region, revenue band, exclusions
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.personas (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  pains jsonb not null default '[]'::jsonb,
  offer_ids uuid[] not null default '{}',
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.competitors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text,
  notes text,
  battlecard jsonb not null default '{}'::jsonb,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.voice_profiles (
  id uuid primary key default gen_random_uuid(),
  owner text not null,                         -- 'brand' or a user_id as text
  rules jsonb not null default '{}'::jsonb,
  banned_phrases text[] not null default '{}',
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.embeddings (
  id uuid primary key default gen_random_uuid(),
  ref_table text not null,
  ref_id uuid not null,
  chunk text not null,
  embedding extensions.vector(768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- CRM
-- =============================================================================
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text not null unique,
  parent_account_id uuid references public.accounts(id) on delete set null,
  industry text,
  employees int,
  region text,
  country text,
  revenue_usd bigint,
  revenue_source_url text,                     -- null or Apollo-only => Gate 1 fails
  revenue_source_kind text check (revenue_source_kind in ('public','apollo')),
  technologies text[] not null default '{}',
  lifecycle text not null default 'Target' check (lifecycle in
    ('Target','Engaged','Open opportunity','Current client','Past client','Lost','Partner','Competitor','Excluded')),
  lost_at timestamptz,
  tier text check (tier in ('1','2','3')),
  owner_user_id uuid references auth.users(id) on delete set null,
  source text,                                 -- seed, apollo, csv_import, inbound, manual
  apollo_org_id text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index accounts_parent_idx on public.accounts(parent_account_id);
create index accounts_lifecycle_idx on public.accounts(lifecycle);

create table public.account_locks (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references public.accounts(id) on delete cascade,
  lock_type text not null check (lock_type in ('client','partner','referral','inbound','none')),
  held_by text,                                -- user id, partner name, etc.
  until timestamptz,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- MOCK: billing records are synthetic only.
create table public.billing_records (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  period date not null,                        -- first day of month
  amount numeric(12,2) not null,
  status text not null default 'paid' check (status in ('paid','due','void')),
  is_synthetic boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, period)
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete set null,
  full_name text not null,
  title text,
  seniority text,
  email text,
  email_status text not null default 'unknown' check (email_status in ('verified','catch_all','invalid','unknown')),
  committee_role text check (committee_role in ('champion','economic_buyer','technical_buyer','influencer','user','blocker')),
  status text not null default 'active' check (status in ('active','moved','bounced','dnc')),
  apollo_id text unique,
  enriched_at timestamptz,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index people_account_idx on public.people(account_id);
create index people_email_idx on public.people(lower(email));

create table public.deals (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  name text not null,
  offer_id uuid references public.offers(id) on delete set null,
  stage text not null default 'Qualified meeting' check (stage in
    ('Qualified meeting','Discovery','Scoping','Proposal sent','Negotiation','Won','Lost')),
  value_usd numeric(12,2),
  source text,                                 -- outbound, inbound, referral, partner, content
  campaign_id uuid,                            -- FK added after campaigns exists
  owner_user_id uuid references auth.users(id) on delete set null,
  bantt jsonb not null default '{}'::jsonb,    -- budget, authority, need, timeline, technical (D16)
  next_step text,
  health text check (health in ('good','at_risk','stalled')),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index deals_owner_idx on public.deals(owner_user_id);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  kind text not null check (kind in ('email','meeting','call','visit','chat','post','note','referral')),
  direction text check (direction in ('in','out','internal')),
  summary text not null,
  occurred_at timestamptz not null default now(),
  source_ref text,
  author text,                                 -- user id, 'claude', 'system'
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index activities_account_idx on public.activities(account_id, occurred_at desc);

create table public.lists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  object text not null default 'accounts' check (object in ('accounts','people','deals')),
  filter jsonb not null default '{}'::jsonb,
  owner_user_id uuid references auth.users(id) on delete set null,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.list_members (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists(id) on delete cascade,
  ref_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (list_id, ref_id)
);

create table public.suppressions (
  id uuid primary key default gen_random_uuid(),
  email text,
  domain text,
  reason text not null check (reason in ('unsubscribe','not_interested','bounce','dnc')),
  until timestamptz,                           -- null = forever
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is not null or domain is not null)
);
create index suppressions_email_idx on public.suppressions(lower(email));
create index suppressions_domain_idx on public.suppressions(lower(domain));

create table public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  contacts jsonb not null default '[]'::jsonb,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  referrer_type text not null check (referrer_type in ('employee','current_client','past_client_champion','channel_partner','investor_advisor')),
  referrer_ref text,
  status text not null default 'Match found' check (status in
    ('Match found','Ask sent','Accepted','Declined','Intro made','Meeting','Opportunity','Won','Lost')),
  sourced_or_influenced text not null default 'sourced' check (sourced_or_influenced in ('sourced','influenced')),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- Outbound and research
-- =============================================================================
create table public.mailboxes (
  id uuid primary key default gen_random_uuid(),
  address text not null unique,
  provider text not null check (provider in ('gmail','graph')),
  daily_cap int not null default 30,
  bounce_threshold numeric(5,4) not null default 0.05,
  status text not null default 'active' check (status in ('active','paused','disconnected')),
  credentials_ref text,                        -- name of env var / secret; never the secret itself
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers(id) on delete restrict,
  parent_campaign_id uuid references public.campaigns(id) on delete cascade,
  name text not null,
  region text,
  owner_user_id uuid references auth.users(id) on delete set null,
  sender_mailbox_id uuid references public.mailboxes(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','active','paused','done')),
  credit_budget int not null default 200,
  brief text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.deals add constraint deals_campaign_fk foreign key (campaign_id) references public.campaigns(id) on delete set null;

create table public.research_recipes (
  id uuid primary key default gen_random_uuid(),
  level text not null check (level in ('offer','campaign','subcampaign')),
  ref_id uuid not null,                        -- offers.id or campaigns.id
  questions jsonb not null default '[]'::jsonb,-- schema in RESEARCH_ENGINE.md, validated with zod
  overrides jsonb not null default '{}'::jsonb,-- region, revenue band, personas, exclusions
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (level, ref_id)
);

create table public.campaign_accounts (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  stage_reached int not null default -1,       -- -1 not run; 0..3 last stage completed
  status text not null default 'queued' check (status in ('queued','researching','stopped','passed','failed','contacted','excluded')),
  stop_reason text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, account_id)
);

create table public.research_answers (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete set null,
  question_key text not null,
  value text,
  quote text,
  source_url text,
  confidence int not null default 0 check (confidence between 0 and 100),
  retrieved_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('draft','active','stale','conflicted','retired')),
  cost jsonb not null default '{}'::jsonb,     -- credits and tokens; Admin only (column grant)
  author text not null default 'agent',        -- agent, claude, user
  overridden_by uuid references auth.users(id) on delete set null,
  overridden_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index research_answers_uniq on public.research_answers(account_id, coalesce(campaign_id, '00000000-0000-0000-0000-000000000000'::uuid), question_key);

create table public.signals (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  kind text not null check (kind in ('job_post','new_leader','funding','site_visit','review','reply','tech_change','news')),
  summary text not null,
  source_url text,
  confidence int not null default 70 check (confidence between 0 and 100),
  detected_at timestamptz not null default now(),
  expires_at timestamptz,
  status text not null default 'active' check (status in ('draft','active','stale','conflicted','retired')),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index signals_account_idx on public.signals(account_id, detected_at desc);

create table public.gate_results (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  gate int not null check (gate between 1 and 7),
  result text not null check (result in ('pass','fail','blocked')),
  reason text not null,
  run_at timestamptz not null default now(),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gate_results_idx on public.gate_results(campaign_id, account_id, gate, run_at desc);

create table public.sequences (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  name text not null,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.sequence_steps (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references public.sequences(id) on delete cascade,
  step_order int not null,
  channel text not null check (channel in ('email','linkedin_task','call_task')),
  day_offset int not null default 0,
  template text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sequence_id, step_order)
);

create table public.sequence_enrollments (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people(id) on delete cascade,
  sequence_id uuid not null references public.sequences(id) on delete cascade,
  current_step int not null default 1,
  status text not null default 'active' check (status in ('queued','active','paused','stopped','done')),
  paused_until timestamptz,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One active sequence per person (GUARDRAILS: "Contact in two campaigns -> one active sequence; second queues").
create unique index one_active_sequence_per_person on public.sequence_enrollments(person_id) where status = 'active';

-- =============================================================================
-- Pipeline and approvals
-- =============================================================================
create table public.plays (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete cascade,
  campaign_id uuid references public.campaigns(id) on delete set null,
  signal_id uuid references public.signals(id) on delete set null,
  title text not null,
  status text not null default 'proposed' check (status in ('proposed','active','done','dismissed')),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.play_steps (
  id uuid primary key default gen_random_uuid(),
  play_id uuid not null references public.plays(id) on delete cascade,
  step_order int not null,
  action text not null,
  autonomy_level text not null default 'L1' check (autonomy_level in ('L0','L1','L2','L3')),
  status text not null default 'pending' check (status in ('pending','done','skipped','blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.artifacts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('email','post','brief','preread','recap')),
  account_id uuid references public.accounts(id) on delete cascade,
  person_id uuid references public.people(id) on delete set null,
  campaign_id uuid references public.campaigns(id) on delete set null,
  play_id uuid references public.plays(id) on delete set null,
  sequence_step int,
  cohort text,                                 -- Inbox grouping, e.g. 'A4 wave 3 · step 1'
  angle text,                                  -- for the message-history guard
  author_user_id uuid references auth.users(id) on delete set null,
  author_kind text not null default 'agent' check (author_kind in ('agent','claude','user')),
  current_version int not null default 1,
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','rejected','sent','blocked','frozen')),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.artifact_versions (
  id uuid primary key default gen_random_uuid(),
  artifact_id uuid not null references public.artifacts(id) on delete cascade,
  version int not null,
  subject text,
  body text not null,
  edited_by uuid references auth.users(id) on delete set null,
  confidence int check (confidence between 0 and 100),
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (artifact_id, version)
);

create table public.citations (
  id uuid primary key default gen_random_uuid(),
  artifact_version_id uuid not null references public.artifact_versions(id) on delete cascade,
  claim_text text not null,
  proof_item_id uuid references public.proof_items(id) on delete set null,
  signal_id uuid references public.signals(id) on delete set null,
  source_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (proof_item_id is not null or signal_id is not null or source_url is not null)
);

create table public.guard_runs (
  id uuid primary key default gen_random_uuid(),
  artifact_version_id uuid not null references public.artifact_versions(id) on delete cascade,
  phase text not null check (phase in ('draft','send')),
  guard text not null,
  result text not null check (result in ('pass','fail','warn')),
  detail text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index guard_runs_idx on public.guard_runs(artifact_version_id, phase);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  artifact_id uuid not null references public.artifacts(id) on delete cascade,
  approver_user_id uuid references auth.users(id) on delete set null,
  state text not null default 'pending' check (state in ('pending','approved','rejected')),
  reason text,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  snapshot jsonb,                              -- the exact version + guard results approved
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.touches (
  id uuid primary key default gen_random_uuid(),
  artifact_id uuid not null references public.artifacts(id) on delete cascade,
  mailbox_id uuid references public.mailboxes(id) on delete set null,
  to_email text,
  provider_message_id text,
  provider_thread_id text,
  sent_at timestamptz,
  status text not null default 'queued' check (status in ('queued','sent','failed','frozen','bounced')),
  error text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.replies (
  id uuid primary key default gen_random_uuid(),
  touch_id uuid not null references public.touches(id) on delete cascade,
  provider_message_id text unique,
  received_at timestamptz not null default now(),
  classification text check (classification in ('interested','later','not_interested','ooo','unsubscribe','bounce')),
  return_date date,                            -- for 'ooo'
  body_excerpt text,
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- Platform and trust
-- =============================================================================
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','running','done','failed','paused','cancelled')),
  attempts int not null default 0,
  max_attempts int not null default 3,
  run_after timestamptz not null default now(),
  locked_at timestamptz,
  idempotency_key text unique,
  last_error text,
  result jsonb,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index jobs_ready_idx on public.jobs(status, run_after);

create table public.spend_ledger (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('apollo','firecrawl','gemini')),
  units numeric(14,4) not null,                -- credits (apollo, firecrawl) or tokens (gemini)
  est_usd numeric(10,4) not null default 0,
  campaign_id uuid references public.campaigns(id) on delete set null,
  account_id uuid references public.accounts(id) on delete set null,
  job_id uuid references public.jobs(id) on delete set null,
  detail text,
  at timestamptz not null default now(),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index spend_ledger_idx on public.spend_ledger(provider, at);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('month','campaign')),
  provider text not null check (provider in ('apollo','firecrawl','gemini')),
  campaign_id uuid references public.campaigns(id) on delete cascade,
  limit_units numeric(14,4) not null,          -- credits, or USD for gemini
  hard_cap_units numeric(14,4),                -- drafting continues to the hard cap
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index budgets_uniq on public.budgets(scope, provider, coalesce(campaign_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.autonomy_settings (
  id uuid primary key default gen_random_uuid(),
  action text not null unique,
  level text not null check (level in ('L0','L1','L2','L3')),
  approver_rule text,
  daily_cap int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Single-row table.
create table public.system_state (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null default true unique check (singleton),
  kill_switch boolean not null default false,
  set_by uuid references auth.users(id) on delete set null,
  set_at timestamptz,
  allowed_email_domain text not null default 'indexnine.com',
  jobs_paused boolean not null default false,  -- set when a budget is exceeded
  jobs_paused_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.system_state (kill_switch) values (false);

-- Append-only ledger. UPDATE/DELETE blocked by trigger.
create table public.events (
  id uuid primary key default gen_random_uuid(),
  actor text not null,                         -- user id, 'agent', 'claude', 'system', 'worker'
  kind text not null,
  ref_table text,
  ref_id uuid,
  data jsonb not null default '{}'::jsonb,
  at timestamptz not null default now(),
  is_synthetic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index events_kind_idx on public.events(kind, at);
create index events_ref_idx on public.events(ref_table, ref_id);

create table public.eval_cases (
  id uuid primary key default gen_random_uuid(),
  number int not null unique,
  name text not null,
  input jsonb not null default '{}'::jsonb,
  expected jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.eval_runs (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  eval_case_id uuid references public.eval_cases(id) on delete cascade,
  passed boolean not null,
  detail jsonb not null default '{}'::jsonb,
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers on every public table ---------------------------------
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function app.touch_updated_at()', t.tablename);
  end loop;
end $$;
