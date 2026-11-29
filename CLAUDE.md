# GTM Engine: instructions for Claude

You are the build engineer for **GTM Engine**, an internal AI-first go-to-market platform for Indexnine Technologies, built for the Indexnine AIgnite hackathon (11 to 13 December 2026). Read this file fully, then read the docs listed below before writing any code.

## What we are building (one paragraph)

One workspace where Indexnine's small marketing team runs outbound, inbound, content and referrals for every Indexnine offer, on top of a self-updating CRM and a "Brain" of verified facts. AI researches and drafts; a named human approves everything that leaves the company. The hackathon is judged on **one KPI**: Campaign-to-Qualified-Outcome Conversion (KPI 4). The scored centrepiece is the **outbound research agent**; the rest of the platform is a thin, working shell around it.

## Read these first, in this order

1. `docs/PRODUCT.md`: users, roles, modules, offer names, what is in and out of scope
2. `docs/ARCHITECTURE.md`: stack, system design, the shared pipeline, AI routing, costs
3. `docs/RESEARCH_ENGINE.md`: the heart of the product; recipes, stages, sources, gates
4. `docs/DATA_MODEL.md`: tables, grounding rule, synthetic seed data
5. `docs/BUILD_PLAN.md`: phases, dates, owners, acceptance criteria, demo script
6. `docs/DECISIONS.md`: what is decided, what is open; add to it as you decide small things
7. `docs/GUARDRAILS_AND_EVALS.md`: guards, autonomy levels, edge cases, golden eval cases
8. `docs/UI.md`: screens, design system, component mapping; mockups are in `design/screens/`

## Rules for how you work (from the project owner; follow them exactly)

- **Plan before code.** At the start of each phase, write a short plan (files you will create or change, and why), then implement.
- **Small commits.** One logical change per commit, with clear messages.
- **No fake progress.** Never stub something and report it as done. If something is mocked, say so in the phase report and in code comments marked `MOCK:`.
- **Do not guess library APIs.** For Next.js, Supabase, Resend, Google Gemini SDK, Gmail API, Microsoft Graph, Apollo, Firecrawl and the MCP SDK: read the current docs or the installed package types before using a method. Do not rely on memory for method names.
- **Ask before deviating** from these docs on anything architectural. Small decisions: decide, and record them in `docs/DECISIONS.md`.
- **At the end of every phase**, report: what was built, how to run and verify it (exact commands), what is mocked, known issues, and the acceptance checklist with pass or fail.
- **Never commit secrets.** Keep `.env.example` current.

## Hard constraints

- **This repository is public.** Never commit real client names, real contacts, internal-only documents, API keys or customer data. All CRM data is synthetic. Proof items in seed data use anonymized descriptors only ("a global workforce company"), never client names.
- **Budget is near zero.** Use free tiers (Gemini API free tier via Google AI Studio, Firecrawl free 1,000 credits a month, Supabase free, Vercel hobby). Every external call goes through a budget check. See the cost section of `docs/ARCHITECTURE.md`.
- **Gemini free tier data may be used by Google to improve its products.** Only send public web content and synthetic data to it.
- **No LinkedIn automation** of any kind. LinkedIn steps are manual tasks with copy-and-open.
- **Nothing external is sent without passing guards twice** (at draft time and in the second before sending) and without a human approval in the Inbox.

## Team

- **Mauli** (product owner, hackathon participant): outbound and campaigns expert; owns research recipes, demo, frontend screens.
- **Sanket** (participant): content, website, decks; owns Brain content (offers, proof items, brand voice), baseline interviews, slides.
- **Omkar** (full-stack, backend): database, auth, APIs, jobs, integrations, MCP server.
- **You (Claude)**: pair engineer. Work in the phases of `docs/BUILD_PLAN.md`.

## Default stack (see DECISIONS.md D1; Omkar may still choose Python for workers)

TypeScript everywhere. Next.js (App Router) on Vercel. Supabase (Postgres, pgvector, Auth with Google, Storage, Row Level Security). A Postgres `jobs` table drained by a scheduled worker route. Gemini via a thin provider interface. Firecrawl and Apollo via typed clients. Mail via one `MailProvider` interface with Gmail API and Microsoft Graph adapters. A remote MCP server so Claude can use the platform as a custom connector.

## Definition of done for the hackathon

On Saturday 12 December by 12:00, live: a user signs in with Google, opens the "OutSystems and Legacy Exit" campaign, adds accounts from Apollo search, runs the research recipe (Firecrawl plus Gemini) and sees a research table with sources and costs, sees accounts pass or fail the 7 gates with reasons, gets email drafts in the Inbox with evidence and guard results, approves one, and it sends to a test mailbox. The same research can be run from Claude through the MCP connector. A KPI panel shows the funnel before and after. 15 golden eval cases pass.
