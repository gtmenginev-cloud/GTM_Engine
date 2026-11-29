# Phase 1: Research engine — plan

## Files and why

| Path | Why |
| --- | --- |
| `lib/research/recipe.ts` | `merge(offer, campaign, subcampaign)` by `question.key`; `enabled: false` removes; origin per question |
| `lib/research/estimate.ts` | Cost estimate before a run: accounts × stages × credits, tokens, budget left |
| `lib/research/stages.ts`, `runner.ts` | Stage 0 free checks → 1 cheap web → 2 full recipe; stop at first failed stage; write answers, signals, spend |
| `lib/research/extract.ts` | One Gemini Flash-Lite call per account per stage; trimmed markdown capped per page; zod-validated JSON; one retry with the schema error, then a visible failure (never a template fallback) |
| `lib/research/pass-rules.ts` | Evaluate `pass_rule` on an answer |
| `lib/providers/llm/{types,gemini}.ts` | `LLMProvider` interface + Gemini adapter (`@google/genai`), model IDs from env |
| `lib/providers/web/firecrawl.ts` | Typed client: map, scrape (markdown only), search; no JSON extraction add-on (D7) |
| `lib/providers/people/apollo.ts` | Typed client: organization + people search (free), email-only enrichment (credits) |
| `lib/budget/{check,ledger}.ts` | `budget.check(kind, estimate)` before every external call; `spend_ledger` after; exceed → jobs pause + Admin alert event |
| `lib/jobs/{queue,worker}.ts`, `app/api/worker/route.ts` | Postgres `jobs` table: enqueue with idempotency key, claim with `FOR UPDATE SKIP LOCKED`, retries with backoff, max runtime |
| `supabase/migrations/*_jobs.sql` | `claim_jobs()` function |
| `app/(app)/outbound/...` | Campaign list, campaign detail (Brief and recipe, Research table), recipe editor, run dialog with estimate |
| `components/research/*` | ResearchTable, cell drawer (value, quote, source, confidence, cost for Admin), override form |
| `tests/unit/*.test.ts` | Recipe merge, pass rules, estimate, extraction validation (node:test) |

## Mocks (stated up front)
- Without `GEMINI_API_KEY`, `FIRECRAWL_API_KEY`, `APOLLO_API_KEY` the real providers refuse to run and the UI says which key is missing. No silent fallback.
- Unit tests use recorded fixtures (`MOCK:`) for provider responses.

---

# Phase 1 report

## What was built
- Recipes: zod schema, three-level merge by `question.key` with `enabled: false`, starter recipes seeded; recipe editor on the campaign "Brief and recipe" tab.
- Providers: `LLMProvider` + Gemini (`@google/genai`, JSON schema output, one retry, then a visible error), Firecrawl (map, markdown scrape, search), Apollo (free people search, company search, org enrich, email-only person enrich). APIs were read from installed type definitions (Gemini, Firecrawl) and docs.apollo.io (Apollo).
- Budget: `checkBudget()` before every external call (also enforces kill switch and paused jobs), `spend_ledger` after; monthly exceed pauses queued jobs and writes a `budget.exceeded` admin alert event.
- Stage runner on the jobs table: stage 0 free checks, stage 1 cheap web, stage 2 full recipe; stops at the first failed stage; cached answers are reused until expiry; grounding check on every quote.
- UI: campaigns list, campaign detail, research table with cell drawer and override, run dialog with estimate, Apollo prospect search, accounts-by-gate board (Phase 2 gates pulled forward because the campaign page needs them).

## How to verify
```bash
npm run test:unit            # recipe merge and pass rules
npm run test:integration     # stage runner against local Postgres (MOCK fixture providers)
npm run dev &
npx tsx --conditions=react-server scripts/smoke/ui-phase1.ts
```
With real keys in `.env.local` (`GEMINI_API_KEY`, `FIRECRAWL_API_KEY`, `APOLLO_API_KEY`): Outbound → OutSystems and Legacy Exit › US mid-market › FinTech wave 3 → Add accounts (Apollo) → Run research.

## Mocked
- `tests/fixtures/providers.ts` (MOCK) stands in for Firecrawl and Gemini in tests and the smoke script. They apply the same budget checks and ledger writes as the real clients.
- No live Gemini, Firecrawl or Apollo call has been made from this environment: no API keys are configured here.

## Known issues
- The 10-real-companies run has **not** been done (needs keys). The real provider code paths are type-checked against the SDKs but not exercised live.
- Apollo POST endpoints are called with query-string parameters, as the API reference declares them; confirm on first live call.
- Re-enabling a question disabled at the same level needs editing the override JSON (minor editor gap).

## Acceptance
| Criterion | Result |
| --- | --- |
| OutSystems recipe on 10 real public companies fills the table with sourced answers | NOT VERIFIED (no API keys here); same flow verified end to end with MOCK fixtures |
| Accounts failing stage 0 or 1 spend no stage-2 credits (verified in `spend_ledger`) | PASS (`tests/integration/research.test.ts`) |
| A cell override is saved with the user and shown as overridden | PASS (browser smoke) |
| Budget exceeded → jobs pause and Admin sees an alert | PASS for pause + `budget.exceeded` event (integration test); the alert is shown on the Admin screen built in Phase 3 |
