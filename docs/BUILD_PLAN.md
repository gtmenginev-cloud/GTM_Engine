# Build plan

Hackathon: Friday 11 December 2026 (4 pm start) to Sunday 13 December (9:00 submission, 10:30 presentation). **Finalists are shortlisted Saturday 12 December at 12:00, so the demo must work end to end by then.** Pre-built code is allowed in the team's reading (to be confirmed in writing with the organisers), so the platform is built before 11 December.

## Judging (what we optimise for)

| Criterion | Weight | Our answer |
| --- | --- | --- |
| Impact on KPI vs baseline | 30% | Campaign-to-qualified-outcome funnel before and after; research time per account; share of accounts reaching a qualified outcome |
| Working prototype, agentic depth (autonomy, planning, tool use) | 30% | Research agent plans stages, calls Apollo, Firecrawl, Gemini and the CRM; also runnable from Claude via MCP |
| Evaluation set, guardrails, governance | 15% | 7 gates, guards twice, Inbox approvals, kill switch, 15 golden evals |
| Feasibility: KPI owner could run it | 15% | Marketing manager can run a campaign alone, in the app or in Claude |
| Presentation | 10% | 10 min + 5 min Q&A |

## Phases

Each phase starts with a written plan and ends with the phase report described in `CLAUDE.md`.

### Phase 0: Foundations (30 Nov to 4 Dec)
Build: Next.js + TypeScript scaffold; Supabase project and migrations for all tables in `DATA_MODEL.md`; Google sign-in limited to indexnine.com; `user_roles` and RLS; app shell (sidebar, top bar, role-based Home routing) using design tokens; synthetic seed generator; `.env.example`; `docs/DECISIONS.md` kept current.
Acceptance:
- [ ] `npm run dev` starts; sign-in with an indexnine.com Google account works; other domains are rejected
- [ ] A user with role `campaigns` lands on the Campaign Home; `manager` on the Manager Home
- [ ] Seed creates about 300 synthetic accounts; every row `is_synthetic = true`
- [ ] RLS: a `seller` cannot read cost data or other sellers' deals (tested)
- [ ] Kill switch toggles and is written to `events`

### Phase 1: Research engine (5 to 6 Dec)
Build: offers, recipes at three levels with merge logic; recipe editor UI; Apollo client (search, enrich email only) behind budget checks; Firecrawl client (map, scrape, search); Gemini client with structured output (zod-validated); stage runner on the jobs table; research table UI with value, quote, source link, confidence, cost; human override of a cell; cost estimate before a run.
Acceptance:
- [ ] Running the OutSystems recipe on 10 real public companies fills the research table with sourced answers
- [ ] Accounts that fail stage 0 or 1 spend no stage-2 credits (verified in `spend_ledger`)
- [ ] A cell override is saved with the user and shown as overridden
- [ ] Budget exceeded → jobs pause and Admin sees an alert

### Phase 2: Gates, drafts, Inbox (7 to 8 Dec)
Build: 7 gates with reasons; committee mapping from Apollo; 5-layer email drafts with citations; deterministic guards (proof lock, naming, suppression, lock, signal age, banned phrases and em dashes, word count, message history, caps, kill switch) plus LLM judge; Inbox with cohort grouping, evidence panel, guard list, approve, edit (re-runs guards), reject with reason; `MailProvider` with one adapter and a single test mailbox; send-time re-check; reply fetch and classification.
Acceptance:
- [ ] A partner-locked or client account fails Gate 1 with the reason shown
- [ ] A draft citing a stale proof item is blocked at draft and at send
- [ ] Editing a draft to add an unverified number makes the proof-lock guard fail
- [ ] Approve sends one email to the test mailbox; a reply is fetched and classified; "unsubscribe" adds a suppression

### Phase 3: Claude connector, KPI, evals (9 Dec)
Build: remote MCP server with the tools in `RESEARCH_ENGINE.md`; auth per user; KPI panel (signals, ICP qualified, contacted, engaged, meeting, qualified outcome) from `events`, with the baseline from past waves; 15 golden eval cases and a runner script.
Acceptance:
- [ ] In Claude, with the connector added, "research <company> with the OutSystems recipe" writes answers to the CRM marked "by Claude"
- [ ] KPI panel numbers match SQL counts over `events`
- [ ] `npm run evals` passes 15 of 15

### Phase 4: Freeze and rehearse (10 Dec)
No new features. Fix bugs. Rehearse the demo twice. Draft slides (Sanket).

### Hackathon days
- Fri 11 Dec from 4 pm: run a real campaign on fresh public data; fix what breaks.
- Sat 12 Dec by 12:00: demo works end to end. Afternoon: polish, eval results, guardrail demo.
- Sun 13 Dec 9:00: submit code, docs, deck. 10:30: present.

## Cut order if time runs out
1. Claude connector  2. Reply classification  3. Gates screen polish. **Never cut the research table with sources**; it is the demo.

## Demo script (10 minutes)
1. The problem in one slide: 0 replies from 290 contacts; research by hand; no CRM.
2. Sign in; Manager Home shows the KPI baseline.
3. Open the OutSystems campaign; show the recipe (offer › campaign › sub-campaign).
4. Add 10 accounts from Apollo search; credit cost shown before enrich.
5. Run research; the table fills with quotes and sources; cheap stages stop bad fits.
6. Gates: show a partner-locked account and an IT-services firm being blocked, with reasons.
7. Inbox: a draft with evidence; one blocked by stale proof; approve one; it arrives in the test mailbox.
8. Claude: the same research run from Claude through the connector.
9. KPI panel before and after; evals 15 of 15; kill switch.
10. Cost: about $25 to $30 a month in production; roadmap: Content, Referrals, Inbound.

## Owners

| Area | Owner |
| --- | --- |
| Schema, auth, RLS, jobs, providers, MCP server | Omkar (with Claude) |
| Recipes, research UI, Inbox UI, demo | Mauli (with Claude) |
| Offers, proof items, voice rules, baseline interviews, slides | Sanket |
