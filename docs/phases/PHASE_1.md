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
