# Phase: Claude research worker for the vendor-displacement pipeline

Status: **approved by the owner on 9 Dec 2026** (message of 9 Dec; do not push). Decisions: D72 (local-only subscription worker), D73 (small choices made while building).

## 1. What and why

Real Apollo accounts found by n8n get their research brief and their email and LinkedIn sequences written by **Claude, under the owner's Claude Pro login**, by a worker the owner runs in this codespace. The results go back to n8n, which reveals work emails with Apollo and pushes the drafts into GTM Engine through the existing sync. The website shows the brief, its sources and which model researched it.

```
n8n (workflow 5, GTM API)                local worker (this codespace)                         GTM Engine (Vercel)
GET  /gtm/research-queue  ───────────▶  scrub vendor terms ▶ research (WebSearch, WebFetch)
                                         ▶ per contact: writer ▶ lint ▶ critic ▶ lint
POST /gtm/research-result ◀───────────  brief, sources, model, contacts + sequences
 (Apollo email reveal, saves rows)
POST /gtm/run {stage:'sync'} ◀────────  once per batch if anything was Briefed
 sync ──────────────────────────────────────────────────────────────────────────────▶  POST /api/integrations/n8n/sync
                                                                                         (guards, Inbox approval, test mailbox)
```

## 2. Decision: the subscription token stays local (D72)

Anthropic's Agent SDK docs do not allow a claude.ai login inside products. So `CLAUDE_CODE_OAUTH_TOKEN`:

- is read only by `scripts/n8n/research-worker.ts`, run by the owner in this codespace;
- is never read by the Next.js app, never set on Vercel, never imported under `app/`, `lib/` or `components/` (a unit test enforces this for the SDK import and the variable name);
- the worker refuses to start when `VERCEL` is set or `NODE_ENV=production`.

Research and drafts for **real prospects** are sent to Anthropic under the owner's Claude Pro plan terms. This is the owner's decision; it is recorded in D72.

## 3. n8n side (built by the owner; do not change from here)

Workflow 5 "GTM API". Header `X-GTM-Secret: N8N_WEBHOOK_SECRET`, base `N8N_WEBHOOK_BASE_URL`.

### 3.1 `GET /gtm/research-queue?limit=1..5`

Marks the returned accounts **Researching** in n8n. Reply:

```
{ accounts: [{ domain, company, industry, employees, revenue, country, whatVendorRuns, relationshipConfidence,
               confidenceReason, abVariant: 'A'|'B', vendorTerms: string[],
               leaders: [{ apolloId, firstName, lastNameHint, title }] }],
  config: { version, briefSystem, draftSystem, criticSystem,
            proofLines: { cost, handover },
            proofByRole: { CEO, CFO, CTO, COO -> 'cost'|'handover' },
            variantQuestions: { A (contains {platform}), B },
            limits: { email1MaxWords: 90, email2MaxWords: 150, email3MaxWords: 150, linkedin1MaxChars: 300,
                      linkedin2MaxWords: 60, maxContacts: 3 },
            bannedPhrases: string[], howFoundPattern, criticismPattern, cadence } }
```

### 3.2 `POST /gtm/research-result`

```
{ domain, status: 'Briefed'|'No Contacts'|'Research Failed', platformName, platformDescription, platformUsers,
  inHouseEngineering, companyNews, brief (markdown), briefSources: url[], abVariant, model,
  contacts: [{ apolloId (must be from leaders), roleType, roleAngle, hook, hookSource, hookIsPersonal,
               sequence: { proofLine, email1: {subject, body}, email2: {subject, body}, email3: {subject, body},
                           linkedin1, linkedin2, draftBasis, lintIssues: string[] } }] }
```

n8n saves the brief, reveals work emails with Apollo (1 credit each), saves contacts and sequences (Pending Approval if no lint issues, Needs Fix if any, No Email if Apollo has none) and replies `{ ok, domain, status, contacts: [{ apolloId, emailFound, sequenceStatus }] }` or 400 `{ error }`.

### 3.3 `POST /gtm/run { stage: 'sync' }`

Pushes drafts into GTM Engine through the existing sync endpoint (PHASE_N8N_BRIDGE.md section 4.1).

## 4. Worker

`npm run n8n:research -- --limit 3 [--dry-run] [--provider claude|gemini]`

**Start checks** (exit non-zero, clear message): `VERCEL` set or `NODE_ENV=production`; provider `claude` (default) without `CLAUDE_CODE_OAUTH_TOKEN`; provider `gemini` without `GEMINI_PAID=true` (real-data fence, D65) or without `GEMINI_API_KEY`; a live run without `N8N_WEBHOOK_BASE_URL` / `N8N_WEBHOOK_SECRET`; `--limit` outside 1 to 5.

**Providers.**
- `claude`: `@anthropic-ai/claude-agent-sdk` with the token from env. Research call: only `WebSearch` and `WebFetch` (no Bash, Read, Write, Edit or any other tool), no project or user settings, capped turns. Drafting calls: no tools.
- `gemini`: `@google/genai`, only when `GEMINI_PAID=true`. Research uses Google Search grounding; drafting uses no tools.

**Per account.**
1. Scrub every `vendorTerm` (and its variants: domain, name without company suffix) out of all text before it reaches any prompt, replacing it with "an outside partner". Model output is scrubbed again before it feeds the next prompt and before the brief is posted.
2. Research with `config.briefSystem` plus the account facts and the leaders list; validate the JSON with zod.
3. Keep only contacts whose `apolloId` is in `leaders`, at most `min(3, limits.maxContacts)`, no duplicates.
4. Build the brief markdown: platform, users, engineering, news, contacts with angle and hook, sources.

**Per contact.**
1. Variant question = `config.variantQuestions[abVariant]` with `{platform}` replaced by `platformName`.
2. Proof line = `config.proofLines[config.proofByRole[roleType]]`.
3. Writer with `config.draftSystem` → lint → critic with `config.criticSystem` plus the lint failures → lint again. Remaining issues go out as `lintIssues` (n8n marks the sequence Needs Fix).

**Lint.** Word and character limits from `config.limits`; plain text only (no HTML, no markdown); no links or web addresses in email 1; the proof line and the variant question present verbatim in email 1; vendor terms absent everywhere; banned phrases absent; `howFoundPattern` and `criticismPattern` absent.

**Failures.** A failed model call (error or output that fails validation) is retried once. If it fails again, the account is posted as `Research Failed`. A 400 from n8n is counted and the batch goes on.

**After the batch.** `POST /gtm/run { stage: 'sync' }` once if anything was Briefed.

**Output.** Counts only. Never names, emails, draft text, prompts or secrets.

**Dry run.** Never calls n8n (the queue marks rows). Reads `tests/fixtures/research-queue.example.json` (synthetic `.example` data), calls the model, and prints the bodies it would post (synthetic data only, so printing them is allowed).

## 5. Website

The sync contract gains an optional `account.researchModel`. Sync stores the brief, its sources and the model as research answers on the account (`account_brief`, `brief_sources`, `research_model`), so they sit behind the real-data fence like every other n8n row (D65). The account page (Research tab) and the Vendor displacement tab show the brief, its sources and which model researched it. n8n's sync stage must send `researchModel` (the `model` the worker posted) for the model to show; until then the page says "model not reported".

## 6. Plan (files and why)

| # | Commit | Files |
|---|---|---|
| 1 | This document | `docs/phases/PHASE_CLAUDE_RESEARCH.md` |
| 2 | Contract and client for the two new webhooks | `lib/integrations/n8n/contract.ts` (queue and result schemas), `lib/integrations/n8n/client.ts` (`researchQueue`, `postResearchResult`), `tests/unit/n8n-client.test.ts` |
| 3 | Pure worker logic: scrub, lint, contact filter, prompts, brief | `scripts/n8n/research/{lint,prompts,brief,schemas}.ts`, scrub in `lib/integrations/n8n/scrub.ts` (shared with sync), `tests/unit/research-worker-logic.test.ts` |
| 4 | Worker: providers, runner, CLI, fixture, tests | `scripts/n8n/research/{providers,run}.ts`, `scripts/n8n/research-worker.ts`, `tests/fixtures/research-queue.example.json`, `tests/unit/research-worker.test.ts` (fake n8n HTTP server, mocked SDK), `tests/unit/claude-token-fence.test.ts`, `package.json` script |
| 5 | Sync stores brief, sources, model (vendor scrubbed from the brief) | `lib/integrations/n8n/contract.ts`, `lib/integrations/n8n/sync.ts`, `tests/unit/n8n-contract.test.ts`, `tests/integration/n8n-sync.test.ts` |
| 6 | Website shows them | `app/(app)/crm/accounts/[id]/page.tsx`, `app/(app)/outbound/[id]/page.tsx`, `components/ResearchBrief.tsx`, `components/BriefMarkdown.tsx`, `lib/integrations/n8n/brief-view.ts`, `lib/outbound/briefs.ts`, `scripts/smoke/ui-n8n.ts` |
| 7 | Docs | `.env.example`, `README.md`, `docs/DECISIONS.md` (D72, D73) |

The worker code lives under `scripts/`, not `lib/`, so the Next.js build can never pull in the Agent SDK. Only the vendor scrub is in `lib/` (it has no SDK import), because sync scrubs stored briefs too.

## 7. Acceptance checklist

1. `npm run n8n:research -- --dry-run --limit 2` runs on the fixture, calls the model, prints the would-post bodies, never calls n8n.
2. The worker refuses to start with `VERCEL=1`, with `NODE_ENV=production`, without the token, and with `--provider gemini` unless `GEMINI_PAID=true`.
3. The Claude research call allows only WebSearch and WebFetch and loads no settings; drafting calls have no tools (asserted in a test against the options passed to the SDK).
4. Vendor terms never reach a prompt (test).
5. Contacts outside `leaders` are dropped; at most 3 (test).
6. Lint catches every rule in section 4 (test).
7. Against a fake n8n: the queue is read once, one result is posted per account with the right status, a failed model call is retried once and then posted as Research Failed, sync runs once only when something was Briefed (test).
8. Output contains counts only: no names, emails or draft text (test).
9. No file under `app/`, `lib/` or `components/` imports the Agent SDK or reads `CLAUDE_CODE_OAUTH_TOKEN` (test).
10. Sync stores brief, sources and model as fenced research answers; the account page and the Vendor displacement tab show them.
11. `.env.example` (names only), README section, D72 and D73.
12. Typecheck, lint and unit tests pass before each commit. Nothing pushed.
