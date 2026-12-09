# Phase: n8n bridge for the vendor-displacement campaign

Status: **approved by the owner on 9 Dec 2026** (approach, scope, data handling and vendor filter; see section 9). Implement it in the order of section 8.

## 1. What and why

The vendor-displacement pipeline already runs in n8n (outside this repo): it finds US mid-market, non-IT companies whose software is run by an offshore IT vendor paid per head, researches them, picks 2 to 3 executives, and writes a 3-email + 2-LinkedIn sequence per executive. GTM Engine becomes its cockpit:

- n8n keeps doing the research and drafting (no change to the n8n logic in this repo).
- n8n **pushes** each finished sequence into GTM Engine: CRM account, person, signal, research answers, and a step-1 draft in the existing approval Inbox through `storeExternalDraft`.
- GTM Engine **starts** n8n stages, adds vendors, shows pipeline counts, and **reports** approve / reject / sent back to n8n.
- All sending stays in GTM Engine: guards twice, human approval, `TEST_RECIPIENT_MAILBOX` redirect (D35). n8n never sends mail.

The n8n side (webhooks, sync workflow, feedback workflow) is built separately by the owner's other Claude session against the contract in section 4. Do not change it from here.

## 2. Pipeline in n8n (for context only)

Stages, each a separate n8n workflow: 0 vendor details, 1a vendor intake and score, 1b client extraction (logo images, case studies, Clutch reviews), 1c filter and match (Apollo enrich, ICP: US, 200 to 2,000 staff, $10M to $1B, not IT services, not government; relationship confidence high / medium / low), 2 research brief (Apollo leaders, platform, in-house engineering, role angle and one hook per contact, A/B variant per account), 3 drafting (writer, rule check, critic, rule check), 4 sync to GTM Engine (new), 5 feedback from GTM Engine (new).

Email rules applied in n8n: plain text, under 150 words, one ask (20-minute call or $1,000 delivery audit with an honest keep / renegotiate / switch outcome), no links in email 1, never name the vendor, never say how we found them, never criticise the vendor, no flattery. Variant A (cost) and B (quality) questions; proof line A "One client's 62-person vendor team is now 35, heading to 17." or B "We take over delivery in under 8 weeks."

## 3. Data handling (hard rules)

The data is REAL (real companies, real executives, real work emails). This repo is public and the platform's default is synthetic data (D12). So:

1. Real rows live only in the hosted Supabase database. Never in `supabase/seed`, fixtures, tests, docs, screenshots, logs or commits. Tests and fixtures use synthetic `.example` domains only (D24).
2. Every row created by the bridge has `is_synthetic = false` and `source = 'n8n'` (accounts) and carries an external reference (section 5).
3. **Fence from Gemini free tier.** Rows that came from n8n (accounts with `source = 'n8n'` and everything hanging off them: people, signals, research_answers, artifacts, artifact_versions, citations, guard_runs, approvals, touches, replies, activities, events about them) must never be sent to Gemini unless `GEMINI_PAID=true`:
   - Ask: `ReadDb` and every Ask source must exclude them (filter in the read layer, not in the prompt). Add a unit test that proves an n8n account and its draft are invisible to Ask tools when `GEMINI_PAID` is not `true`.
   - Guards: `runGuards` must skip the LLM judge for these artifacts when `GEMINI_PAID` is not `true`, and record a `guard_runs` row `llm_judge` = `warn` with detail "AI judge skipped: real prospect data, free-tier Gemini". Deterministic guards always run.
   - Any other Gemini call path (reply classification, summaries, MCP drafting helpers): check and fence the same way. List what you checked in the phase report.
4. Sending stays redirected to `TEST_RECIPIENT_MAILBOX` (D35). Do not set `ALLOW_REAL_RECIPIENTS`.
5. The vendor name is internal-only: stored for the operator, never placed in any draft, subject, citation text or anything a prospect could see. Add a draft-time check: if the draft contains the vendor name or domain, the draft is stored as `blocked` with a guard row explaining why.
6. Never log request bodies from n8n. Log counts and ids only.

## 4. Contract

### 4.1 n8n -> GTM Engine: `POST /api/integrations/n8n/sync`

Auth: `Authorization: Bearer <N8N_INGEST_SECRET>`, compared in constant time. Missing env = 503 "bridge not configured". Wrong token = 401. Body over 1 MB = 413. Validate with zod; unknown keys ignored; strings trimmed; max 20 items per call.

```json
{
  "source": "n8n.vendor_displacement",
  "version": 1,
  "items": [
    {
      "sequenceKey": "apollo person id (unique per contact)",
      "account": {
        "domain": "acme.example", "company": "Acme", "employees": 850, "revenue": "220M", "industry": "logistics",
        "country": "United States", "platformName": "the dealer portal", "platformUsers": "dealers and staff",
        "whatVendorRuns": "dealer portal build and support", "inHouseEngineering": "small team: ...",
        "relationshipConfidence": "high", "confidenceReason": "...", "evidenceUrl": "https://...",
        "brief": "markdown, up to 8,000 chars", "briefSources": ["https://..."], "abVariant": "A"
      },
      "vendor": { "name": "internal only", "website": "vendor.example" },
      "contact": {
        "apolloPersonId": "...", "fullName": "...", "firstName": "...", "title": "...", "roleType": "CEO|COO|CFO|CTO",
        "email": "...", "emailStatus": "verified", "linkedinUrl": "https://...", "roleAngle": "...",
        "hook": "...", "hookSource": "https://...", "hookIsPersonal": true
      },
      "sequence": {
        "variant": "A", "proofLine": "...",
        "email1": { "subject": "...", "body": "..." }, "email2": { "subject": "...", "body": "..." },
        "email3": { "subject": "...", "body": "..." },
        "linkedin1": "...", "linkedin2": "...", "draftBasis": "...", "lintIssues": ""
      }
    }
  ]
}
```

Response 200: `{ "results": [ { "sequenceKey": "...", "status": "created" | "duplicate" | "rejected", "artifactId": "uuid?", "reason": "string?" } ] }`. One bad item never fails the batch. Idempotent: the same `sequenceKey` twice for the campaign returns `duplicate` and changes nothing.

### 4.2 GTM Engine -> n8n (n8n webhooks, built on the n8n side)

Base URL `N8N_WEBHOOK_BASE_URL` (e.g. `https://<instance>.app.n8n.cloud/webhook`). Header `X-GTM-Secret: <N8N_WEBHOOK_SECRET>`. JSON in, JSON out, 15 s timeout, never block a page render on them.

| Method and path | Body | Response |
| --- | --- | --- |
| `POST /gtm/vendors` | `{ "vendors": [ { "name": "...", "website": "domain", "reviewUrls": "comma-separated URLs" } ] }` (max 20) | `{ "accepted": n }` and stage 1a starts |
| `POST /gtm/run` | `{ "stage": "1a" \| "1b" \| "1c" \| "2" \| "3" \| "sync" }` | `{ "started": true, "stage": "..." }` (returns at once; the stage runs in the background) |
| `GET /gtm/status` | none | `{ "vendors": {status: count}, "mentions": {...}, "accounts": {...}, "contacts": {...}, "sequences": {...}, "lastRunAt": "iso" }` |
| `POST /gtm/feedback` | `{ "sequenceKey": "...", "decision": "approved" \| "rejected" \| "sent" \| "replied" \| "bounced", "reason": "string?", "at": "iso" }` | `{ "ok": true }` |

## 5. Data model changes (one migration)

Check the current schema first; add only what is missing:
- `accounts.external_ref text`, `people.external_ref text`, `artifacts.external_ref text` (n8n keys: domain, apolloPersonId, `sequenceKey:step`), with unique partial indexes where not null.
- A small table `integration_links` is NOT needed if the columns above are enough; do not add it unless you must.
- Store the vendor (internal-only) as an account-level research answer `question_key = 'incumbent_vendor'`, readable only by admin and campaigns roles (RLS or column grant), never by Ask.
- RLS: new columns follow the table's existing policies. Run `npm run test:rls`.

## 6. What sync does per item (server code, service-role client, one transaction-like unit per item)

1. Ensure the campaign "Vendor displacement" exists (created once by a script `scripts/n8n/ensure-campaign.ts` that reads owner email and sender mailbox from env; not in a migration, not in seed). The campaign owner is the approver (D37).
2. Upsert account by domain (`source = 'n8n'`, `is_synthetic = false`, tag Outbound / lifecycle per existing rules), and `campaign_accounts` (status `passed`).
3. Upsert person by `apolloPersonId` (email, email_status, title, committee_role from roleType).
4. Signal for the hook (`kind = 'news'`, summary = hook, source_url = hookSource, detected_at = now, status active). Research answers for platform, platform users, in-house engineering, relationship confidence (value = confidence, quote = reason, source_url = evidenceUrl), with `retrieved_at = now`.
5. Proof items: the two proof lines and the audit offer must exist in the Brain as active, anonymized proof items (codes e.g. `PV-VD-01` cost result, `PV-VD-02` handover time, `PV-VD-03` audit offer terms). Create them with a one-off script, not seed, only if missing; the owner confirms the wording. Cite the matching proof item(s) and the hook signal on the step-1 draft so `proof_lock` and `signal_age` pass without weakening any guard. Do not add numbers to `ALLOWED_NUMBER_PHRASES` to make drafts pass.
6. Step 1: `storeExternalDraft` with `authorKind` 'claude'-equivalent for automation (add `'automation'` if the type and DB allow; otherwise record it in DECISIONS), `cohortLabel: '(n8n)'`, `angle: 'Vendor displacement ' + variant`, plus `external_ref = sequenceKey + ':1'`. The footer (unsubscribe + postal address) is added by the existing code.
7. Steps 2 and 3: store as artifacts with `sequence_step` 2 and 3, status `draft` (not in the Inbox yet), linked by `external_ref`. Read how the app handles later steps today (`lib/pipeline/execute.ts`, sequences, `lib/outbound/tasks.ts`) and reuse it; do not invent a second scheduler. Their approval happens when their step comes due, through the same Inbox.
8. LinkedIn 1 and 2: manual tasks only (D6), using the existing task mechanism, with copy-and-open text. No automation.
9. `lintIssues` non-empty: still store, but the Inbox card shows the n8n lint issues next to the guard results.
10. Event `n8n.sync.item` with ids only.

## 7. App changes

- `lib/integrations/n8n/` : `contract.ts` (zod schemas from section 4), `client.ts` (calls to the four n8n webhooks with timeout and typed errors), `sync.ts` (section 6), `fence.ts` (is this account / artifact from n8n; used by Ask, guards and any Gemini path).
- `app/api/integrations/n8n/sync/route.ts` (section 4.1). Check the current Next.js route handler docs in `node_modules/next/dist/docs/` first.
- Feedback to n8n: when an n8n artifact is approved, rejected, sent, replied or bounced, enqueue a `jobs` row `n8n.feedback` (idempotency key = artifact id + decision); the worker calls `POST /gtm/feedback`. Failures retry with the existing job retry rules and never block approval or sending.
- UI, inside the existing Outbound workspace (follow `docs/UI.md`, D56, D57, D58): a "Vendor displacement" panel on the campaign page (or a sub-route if that fits D56 better) with: pipeline counts from `GET /gtm/status` (with a "last updated" time and a clear error state), "Run stage" buttons (operators only, confirm dialog, disabled while a run is starting), an "Add vendors" form (name, website, review URLs; max 20 rows), and a link to the Inbox filtered to cohort "(n8n)". Drafts themselves appear in the existing Inbox; do not build a second approval screen.
- Roles: only roles that can operate outbound may run stages, add vendors or see the incumbent vendor field.
- `.env.example`: `N8N_INGEST_SECRET`, `N8N_WEBHOOK_SECRET`, `N8N_WEBHOOK_BASE_URL`, `N8N_CAMPAIGN_OWNER_EMAIL`, with comments. Never commit values.
- README: a short "n8n bridge" section (what it is, env vars, how to test with the synthetic fixture).
- `docs/DECISIONS.md`: add rows (next free numbers) for: the bridge approach, the real-data fence, external_ref, automation author kind, proof items for the campaign, feedback via jobs.

## 8. Order of work (small commits, one logical change each)

1. Read CLAUDE.md, the docs it lists, this file, and `git status` / `git log -5`. If anything here contradicts the docs or the current code, stop and ask the owner before coding.
2. Migration (section 5) + `npm run test:rls`.
3. `contract.ts` + unit tests (valid, invalid, oversize, unknown keys) with synthetic data only.
4. `fence.ts` + Ask read-layer filter + guards judge skip + unit tests proving the fence.
5. `sync.ts` + route + integration test against local Supabase with a synthetic fixture `tests/fixtures/n8n-sync.example.json` (domains `.example`, fake people): first call `created`, second call `duplicate`, draft in Inbox with guards run, steps 2 and 3 stored, LinkedIn tasks created, no Gemini call made.
6. `client.ts` + feedback job + tests with a mocked fetch.
7. UI panel and actions + role checks.
8. Scripts: `ensure-campaign.ts`, `ensure-proof-items.ts` (print what they would create; `--apply` to write).
9. `.env.example`, README, DECISIONS, and the phase report (built, how to run and verify with exact commands, what is mocked, known issues, acceptance checklist with pass/fail).

Run `npm run typecheck`, `npm run lint`, `npm run test:unit` and the relevant integration tests before each commit that touches code. Do not push; the owner pushes.

## 9. Owner decisions (9 Dec 2026)

- Approach: connect n8n to GTM Engine (n8n researches and drafts; GTM Engine approves and sends). Porting into the app's research engine is a later phase.
- Scope: the vendor-displacement workflows only. The older n8n workflows (legacy leads, cold outreach sender/stats/replies) are not connected; n8n must not send mail.
- Real data: stored only in hosted Supabase, flagged real, fenced from Ask and the Gemini free tier, never in the repo; sends still go to the test mailbox.
- Vendor filter in n8n: every vendor that sells per-head teams goes to client extraction; the not-adapted score is kept as a ranking column.

## 10. Acceptance checklist

- [ ] Synthetic fixture sync creates account, person, signal, research answers, step-1 draft in the Inbox (cohort "(n8n)"), steps 2 and 3, and 2 LinkedIn tasks; a repeat call returns `duplicate`.
- [ ] Wrong or missing bearer token is refused; missing env returns 503.
- [ ] Step-1 draft passes `proof_lock`, `signal_age`, `region_policy` with cited proof items and the hook signal; no guard was weakened.
- [ ] A draft containing the vendor name is blocked.
- [ ] Ask cannot see n8n rows without `GEMINI_PAID=true` (unit test); the LLM judge is skipped for them (guard row present).
- [ ] Approving an n8n draft enqueues `n8n.feedback`; sending still goes to `TEST_RECIPIENT_MAILBOX`.
- [ ] Panel shows status counts, starts a stage, adds vendors; non-operators cannot.
- [ ] No real company, person or vendor name anywhere in the diff.
- [ ] typecheck, lint, unit and integration tests pass.
