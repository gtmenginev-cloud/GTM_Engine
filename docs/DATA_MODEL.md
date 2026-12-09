# Data model

Postgres on Supabase. About 30 tables in six groups. Every table has `id uuid`, `created_at`, `updated_at`. RLS on every table.

## Grounding rule

Every fact row (proof item, signal, research answer, account fact) carries `source_url`, `confidence` (0 to 100), `retrieved_at` or `verified_at`, `ttl_days` or `expires_at`, and `status` (draft, active, stale, conflicted, retired). Only `active` facts with a source can be cited in anything external. Proof items also carry `naming` (named, anonymized, internal_only) and `anon_descriptor`.

## Tables

### Identity and access
| Table | Key columns |
| --- | --- |
| `profiles` | user_id (auth.users), full_name, email, title |
| `user_roles` | user_id, role (admin, manager, campaigns, content, design, seller, leadership, contributor) |
| `delegations` | from_user, to_user, scope (e.g. approve outbound step 1), expires_at |

### Brain
| Table | Key columns |
| --- | --- |
| `offers` | code (A1..B3), name, family, buyer_trigger, owner_user_id, active |
| `proof_items` | code (e.g. PV-A4-01), offer_id, result_text, metric, baseline, anon_descriptor, naming, source_url, status, expires_at |
| `icp_segments` | offer_id, rules jsonb (industry, size, region, revenue band, exclusions) |
| `personas` | name, pains jsonb, offer_ids |
| `competitors` | name, notes, battlecard jsonb |
| `voice_profiles` | owner (brand or user_id), rules jsonb, banned_phrases text[] |
| `embeddings` | ref_table, ref_id, chunk, embedding vector |

### CRM
| Table | Key columns |
| --- | --- |
| `accounts` | name, domain (unique), parent_account_id, industry, employees, region, revenue_usd, revenue_source_url, lifecycle, tier, owner_user_id, source, is_synthetic, external_ref (n8n, D66) |
| `account_locks` | account_id (unique), lock_type (client, partner, referral, inbound, none), held_by, until |
| `billing_records` | account_id, period (month), amount, status (MOCK: synthetic) |
| `people` | account_id, full_name, title, seniority, email, email_status (verified, catch_all, invalid, unknown), committee_role, status (active, moved, bounced, dnc), apollo_id, enriched_at |
| `deals` | account_id, name, offer_id, stage, value_usd, source, owner_user_id, bantt jsonb, next_step, health |
| `activities` | account_id, person_id, kind (email, meeting, call, visit, chat, post, note, referral), direction, summary, occurred_at, source_ref |
| `lists`, `list_members` | saved segments |
| `suppressions` | email or domain, reason (unsubscribe, not_interested, bounce, dnc), until |
| `partners` | name, contacts jsonb |
| `referrals` | account_id, person_id, referrer_type, referrer_ref, status, sourced_or_influenced |

### Outbound and research
| Table | Key columns |
| --- | --- |
| `campaigns` | offer_id, parent_campaign_id (null for campaign, set for sub-campaign), name, region, owner_user_id, sender_mailbox_id, status, credit_budget |
| `research_recipes` | level (offer, campaign, subcampaign), ref_id, questions jsonb (schema in RESEARCH_ENGINE.md) |
| `campaign_accounts` | campaign_id, account_id, stage_reached, status |
| `research_answers` | account_id, campaign_id, question_key, value, quote, source_url, confidence, retrieved_at, expires_at, cost jsonb, overridden_by |
| `signals` | account_id, kind (job_post, new_leader, funding, site_visit, review, reply), summary, source_url, confidence, detected_at, expires_at |
| `gate_results` | campaign_id, account_id, gate (1..7), result (pass, fail, blocked), reason, run_at |
| `sequences`, `sequence_steps` | campaign_id; step order, channel (email, linkedin_task, call_task), day_offset, template |
| `sequence_enrollments` | person_id, sequence_id, current_step, status (active, paused, stopped, done), unique active per person |
| `mailboxes` | address, provider (gmail, graph), daily_cap, status, credentials_ref (secret stored outside DB) |

### Pipeline and approvals
| Table | Key columns |
| --- | --- |
| `plays`, `play_steps` | from Chief-of-Staff suggestions; step autonomy level |
| `artifacts`, `artifact_versions` | kind (email, post, brief, preread, recap, linkedin_note), account_id, person_id, author_user_id, author_kind (agent, claude, user, automation), current_version, external_ref and external_notes (n8n, D66) |
| `citations` | artifact_version_id, claim_text, proof_item_id or source_url |
| `guard_runs` | artifact_version_id, phase (draft, send), guard, result, detail |
| `approvals` | artifact_id, approver_user_id, state (pending, approved, rejected), reason, decided_at, snapshot jsonb |
| `touches` | artifact_id, mailbox_id, provider_message_id, sent_at, status |
| `replies` | touch_id, received_at, classification (interested, later, not_interested, ooo, unsubscribe, bounce), body_excerpt |

### Platform and trust
| Table | Key columns |
| --- | --- |
| `jobs` | kind, payload, status, attempts, run_after, idempotency_key, last_error |
| `spend_ledger` | provider (apollo, firecrawl, gemini), units, est_usd, campaign_id, job_id, at |
| `budgets` | scope (month, campaign), provider, limit_units |
| `autonomy_settings` | action, level (L0..L3), approver_rule, daily_cap |
| `system_state` | kill_switch bool, set_by, set_at |
| `events` | append-only: actor, kind, ref_table, ref_id, data jsonb, at |
| `eval_cases`, `eval_runs` | golden evals |

## Synthetic seed data (MOCK)

The repo is public and the team will not use real client data. `supabase/seed` generates, deterministically from a fixed random seed:

- About 300 accounts across ICP industries (FinTech, PropTech, logistics, healthcare, SaaS, credit unions, retail), sizes 50 to 1,000, mostly US; 10% anti-ICP (IT services, too small) to exercise Gate 1.
- 3 to 6 people per account with titles and committee roles; some catch-all and bounced emails.
- 20 to 30 clients with monthly `billing_records`; 5 to 8 past clients whose billing stopped.
- A few partner locks (a fictional channel partner) and referral locks.
- Proof items with anonymized descriptors only, including one stale and one conflicted item to exercise guards.
- Two campaigns (OutSystems and Legacy Exit wave 3; AI-First Testing verticals) with recipes from `RESEARCH_ENGINE.md`.
- Every seeded row has `is_synthetic = true`; seed code carries `MOCK:` comments.

Real public web data (Firecrawl) and real Apollo search results may be pulled into this database during the demo; never real customer data.

## Lifecycle rules (database functions or worker jobs)

- Deal Won → account `Current client`; lock `client`; stop all enrollments for its people.
- No billing in the most recent billing period after previous billing → `Past client`.
- Deal Lost → `Lost`; back to `Target` after a cooling-off period (config).
- Interested reply or meeting → `Engaged`.
- Re-enrichment shows a new employer → person `moved`; create person at new account; if past champion, create a referral signal.
- Bounce → email invalid; unsubscribe → suppression forever.
