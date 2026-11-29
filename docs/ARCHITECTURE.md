# Architecture

## Overview

One Next.js app, one Supabase project, one background worker, a remote MCP server, and a few rented APIs. Owned IP: the pipeline, the research engine, the guards and the Brain. Everything else is a pipe.

```
                Users (browser)                  Claude (team's paid seats)
                      |                                    |
          Next.js app on Vercel  <-------------  MCP server (custom connector)
     (UI, route handlers, webhooks,                 same codebase, /api/mcp
      worker trigger on a schedule)
                      |
     Shared pipeline:  Signal -> Play -> Artifact -> Guards -> Inbox -> Execute -> Event
                      |                                                    |
     Supabase: Postgres (+pgvector), Auth (Google), Storage, RLS     Rented pipes:
     jobs table feeds the worker                                     Apollo, Firecrawl, Gemini,
                                                                      Gmail API / Microsoft Graph,
                                                                      Semrush, GA4 (later), Slack (later)
```

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Language | TypeScript (strict) | D1 recommends TS everywhere; Omkar may propose Python workers, ask first |
| Web app | Next.js App Router | Server components for reads, route handlers for writes and webhooks |
| UI | Indexnine Design System tokens + ported components | See `UI.md`; Tailwind allowed for layout if tokens are used for colour and type |
| Database | Supabase Postgres + pgvector | All tables in `DATA_MODEL.md`; migrations in `supabase/migrations` |
| Auth | Supabase Auth, Google provider, restricted to `indexnine.com` | One login for all; roles in `user_roles`; RLS on every table |
| Jobs | Postgres `jobs` table + scheduled worker route (Vercel Cron or Supabase scheduled function) | Idempotency keys, retries with backoff, max runtime per job; verify Vercel function time limits in current docs |
| LLM | Gemini via `LLMProvider` interface | Flash-Lite for extraction and classification; Flash for drafting; structured JSON output validated with zod |
| Web research | Firecrawl API | scrape, map, search; do extraction ourselves with Gemini (Firecrawl JSON extraction costs +4 credits a page) |
| People data | Apollo API | Search is free; enrichment spends credits; email only by default |
| Mail | `MailProvider` interface: Gmail API adapter (indexnine.com, Google Workspace) and Microsoft Graph adapter (indexnine.tech and indexninetech.com, Microsoft 365) | Hackathon: one test mailbox only |
| SEO / AI visibility | Semrush (plan includes AI Visibility toolkit) | After hackathon; via API units or Semrush MCP |
| Claude | Remote MCP server exposing GTM Engine tools | Added as a custom connector in Claude; Team plans need an Owner to add it; must be reachable on the public internet |
| Hosting | Vercel + Supabase free tiers | |

## Suggested repo layout

```
/app                      Next.js routes (app router)
  /(auth)/login
  /(app)/home, /inbox, /outbound/..., /crm/..., /brain, /admin/...
  /api/worker             scheduled job runner
  /api/webhooks/...       mail replies, Apollo async enrichment
  /api/mcp                MCP server endpoint
/lib
  /db                     supabase clients, typed queries
  /auth                   session, roles, permission helpers
  /pipeline               signal, play, artifact, guards, inbox, execute, events
  /research               recipes, stage runner, extractors, cost estimator
  /gates                  the 7 gates
  /guards                 deterministic guards + LLM judge
  /providers              llm/gemini.ts, web/firecrawl.ts, people/apollo.ts, mail/gmail.ts, mail/graph.ts
  /budget                 budget checks and spend ledger
  /mcp                    tool definitions for the MCP server
/components               UI components (ported from the design system)
/supabase/migrations      SQL migrations
/supabase/seed            synthetic data generator (MOCK)
/evals                    golden eval cases and runner
/docs                     these docs
```

## The shared pipeline

| Step | Meaning | Table |
| --- | --- | --- |
| Signal | A sourced, dated, scored input (job post, new leader, site visit, reply) | `signals` |
| Play | A plan of steps, each with an autonomy level | `plays`, `play_steps` |
| Artifact | A versioned draft (email, post, brief, pre-read) with citations | `artifacts`, `artifact_versions`, `citations` |
| Guards | Deterministic checks first, then an LLM-as-judge rubric | `guard_runs` |
| Inbox | Approval addressed to the named human | `approvals` |
| Execute | The only step with external side effects; re-runs guards first | `touches` |
| Event | Append-only ledger row | `events` |

Rules: guards run at draft time AND at execute time; any human edit re-runs guards; failures are always visible; one owner per account at a time (`account_locks`).

## AI routing and cost control

| Job | Model | Why |
| --- | --- | --- |
| Extract answers from scraped pages, classify replies, tag, dedupe | Gemini 3.1 Flash-Lite | Free tier now; about $0.25 in / $1.50 out per 1M tokens when paid |
| Draft emails and short content from approved proof | Gemini Flash (current 3.x) | Better writing; use batch mode (half price) for overnight jobs |
| Deep research on top accounts, long-form drafting, Ask | Claude through the MCP connector | Runs on the team's existing paid seats, zero API cost to us |
| Gemini 4 Carbon | Not used | Paid only; $4 in / $20 out per 1M tokens from 1 Dec 2026 |

Model IDs and prices change: read the current Gemini docs before hard-coding; keep model IDs in config.

**Token discipline (implement in code, not as advice):**
- Research answers are cached with a source and an expiry; never re-research before expiry unless a new signal arrives.
- Stage research cheapest first and stop an account at its first failed stage.
- Send trimmed markdown to models, never raw HTML; cap characters per page.
- Every external call passes `budget.check(kind, estimate)` first and writes to `spend_ledger` after. Budgets per campaign and per month. When exceeded: background jobs pause, Admin is notified.
- Prefer one structured extraction call per account over one call per question.

**Expected cost after the hackathon:** about $25 to $30 a month for 300 accounts researched and 600 drafts (Firecrawl Hobby $19; Gemini a few dollars). Hackathon: $0 on free tiers.

## Security and privacy

- Google sign-in restricted to the `indexnine.com` domain; reject others server-side.
- Row Level Security on every table; role checks in server actions too.
- API keys only in environment variables; never sent to the browser.
- Synthetic data only in this public repo and on Gemini free tier.
- The MCP server authenticates every call (OAuth or a per-user token) and enforces the same role permissions.
- Kill switch: a `system_state.kill_switch` flag checked by every executor; when on, queued sends freeze and the UI says already-sent messages cannot be recalled.

## Environment variables (keep `.env.example` current)

See `.env.example` in the repo root.
