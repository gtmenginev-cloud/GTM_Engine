# CRM redesign and Content Health Engine: plan and handoff

Source: the spec "GTM Engine: CRM Redesign and Content Health Engine Spec" (project doc, 2 Dec 2026) and the owner's answers in chat. Work directly on `main` (owner's instruction, 2 Dec): small commits, one logical change each, no PRs.

## Already done on main (2 Dec, Claude in the cloud workspace)

| Commit | What |
| --- | --- |
| CRM accounts: role-based sub-tabs | Accounts opens on a tab per role (seller: Current clients; campaigns: Targeted, tagged Outbound; others: Open opportunities). Excluded and All are small links. At most 7 columns per tab. Owner falls back to the deal owner. |
| CRM people: sub-tabs, filters | Buying committees, Client contacts, Engaged, Prospects (Outbound), All. Filters: committee role, email status, contact status. 50 per page. Same email twice is flagged "Possible duplicate". |
| CRM deals: draggable board | `components/crm/DealBoard.tsx`: drag between stages or use the stage select; Won and Lost drop zones; BANTT n/5 chip from Discovery on; next step mentioning "discovery" on a Scoping+ deal is flagged. Account header owner fixed. |

**Not verified:** the cloud workspace had no `node_modules` and no network for `npm install`, so these commits were NOT type-checked or built. Step 0 below is mandatory.

## Step 0: verify what is on main

```bash
git pull
npm install
npm run typecheck
npm run build
npm run db:reset   # local Supabase; then sign in with a dev user and open /crm/accounts, /crm/people, /crm/deals
```

Fix any type or runtime errors in the three commits above first, as their own commit. Check in the browser: a seller lands on Current clients; People filters combine; dragging a Discovery deal with missing BANTT to Scoping is refused with the BANTT message and the card snaps back; dragging Qualified meeting to Discovery works.

## Task A: data fixes the QA found (seed and lifecycle)

1. Duplicate people with the same email at one account (Rowan Ramsey at Brindle Federal; Avery Mercer at Granite Software). Fix the seed generator (`supabase/seed/generate.ts`) so emails are unique per account, regenerate `seed.sql`.
2. Last touch disagrees: the account brief says "visited pricing this week (18 Sept)" and "no live signal under 60 days" while the list says "Visit 2 months ago". Make the brief and the list read the same source (latest non-note activity) and print the real date, not "this week".
3. Accounts says 11 Open opportunity, Deals shows 8 open deals. Either the lifecycle trigger or the seed leaves accounts as Open opportunity with no open deal. Make lifecycle follow deals (see `20261130000300_lifecycle.sql`) and fix the seed.
4. Seeded `next_step` must fit the stage (no "Book discovery call" on Scoping, Proposal sent or Negotiation deals).

## Task B: deal page `/crm/deals/[id]`

Plan first (files, migration), then build.

- Migration: `deals` add `next_step_due date`, `lost_reason text`, `won_start_date date`; new `deal_people (deal_id, person_id, role)` with RLS matching `deals`.
- Page: stage path across the top (clickable; same `updateDeal` gate); left = the fields the current stage needs (Qualified meeting: value, offer, source; Discovery: BANTT; Scoping: scope notes, value; Proposal sent: proposal date, value; Negotiation: close date); centre = this deal's activities only; right = buying committee (`deal_people`) with roles, account link, next step + due date.
- Lost requires a reason from a list (Price, Timing, Went with competitor, No decision, Not a fit, Other). Sales has not confirmed it: keep the list in one constant so it is easy to change. Won asks for a start date. Apply the same rules to the board's Won/Lost drop zones (open a small dialog before calling `updateDeal`).
- Board cards and account deal panel link to the deal page.
- BANTT on the account panel: hidden at Qualified meeting (show a quiet "0 of 5 known" chip), full at Discovery.

## Task C: structured activity logging, always linked

- Migration: `activities` add `deal_id uuid references deals`, `subtype text` (meeting type or note type), `outcome text`, `attendee_person_ids uuid[]`, `next_step text`, `next_step_due date`, `details jsonb`. Keep `kind`.
- Replace the two blank drawers in `components/crm/AccountActions.tsx` with one "Log activity" drawer with typed forms:
  - Meeting: date/time, type (Discovery, Scoping, Demo, Proposal review, Check-in; unconfirmed by sales, keep in one constant), attendees (people at the account, multi-select), outcome (Completed, No show, Rescheduled, Cancelled), summary, decisions, objections, next step + due date, optional "move stage to".
  - Call: date, person, outcome (Connected, Voicemail, No answer), summary, next step.
  - Note: type (Discovery insight, Objection, Pricing, Competitor intel, Internal update, Risk), person, text.
  - Task: owner, due date, person, deal.
- Person and the open deal are pre-filled from where the user clicked and are required (a note must link to at least one person or a deal).
- `logActivity` in `lib/actions/crm.ts` takes a zod-validated object; keep the KPI trigger behaviour for meetings (D40).
- Timeline rows show the linked person and deal.

## Task D: Capture by voice or chat (the default way in)

Owner's requirement: adoption is the main reason CRMs fail; logging must be as easy as sending a message.

- A Capture box on account, deal and person pages: a mic button and a text box. Mic uses the browser's Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`; read MDN before using it; hide the mic where unsupported).
- Server action `draftActivityFromText({ text, accountId, dealId? })`: budget check, then the extract model via the existing provider interface, with the account's people and open deals as context; returns a structured draft in the Task C shape. Match people by name only among that account's people; never invent ids.
- Show a confirm card with every field editable; nothing is saved until Save, which calls the Task C `logActivity`.
- Ask: add a `propose_activity` tool that works like `propose_email_draft` (D51): it only proposes; the click saves.
- Owner decision (2 Dec): Capture is **demo-only** for now. Only synthetic accounts may use it (`accounts.is_synthetic = true`); elsewhere the Capture box is disabled with a notice "Capture is demo-only until a paid AI key is set up". Real use waits for a paid Gemini key (free-tier rule in CLAUDE.md).

## Task E: Content Health Engine (hackathon: worked example only)

Owner's answers: one-pagers are separate from the offering page; offerings do not group; an offering with no SME baseline shows a dash and its deck acts as the baseline; higher pieces (corporate deck included) are checked against the baseline AND the deck, plus a bottom-up survival check. For the hackathon it is an example in the platform, not a working upload pipeline. Say so on screen.

- Lives in the Content Engine, reads from Offerings and proof. Route: next to the Offerings and proof screen (check `lib/routes.ts`), e.g. `/brain/content-health`.
- Layers (per offering): Baseline, Offering deck, Offering page ("offering" and "service" mean the same thing, so the service page IS the offering page), Offering one-pager. Company-wide: Corporate one-pager, Corporate deck, Website (homepage and general pages only: About, case studies; offering pages have their own column).
- Data: `content_assets (id, offer_id null for company-wide, layer, title, updated_at, is_synthetic)` and `content_claims (asset_id, offer_id, claim_key, value, basis, quote, proof_code)`. Seed a small synthetic example. **This repo is public: anonymise everything** (no client names; use descriptors such as "a large airline"; no internal documents).
- Pure functions in `lib/content-health/` with unit tests: per offering × layer status (Healthy, Conflict n, Stale, Missing, No baseline "–", Draft), score, and the survival trace per baseline claim (Carried, Changed, Dropped, Added).
- Screens: Level 1 table (offerings × layers, colour per status, score); click a row for Level 2 (claims × layers + survival trace); click a cell for Level 3 (quote, asset, date, proof code, actions "Fix in source" and "Mark intended"; both are roadmap notices for the hackathon, D42 style).
- Mark the screen "Example data: shows how the health check works" and the seed `MOCK:`.

## Order

Step 0 → A → B → C → D → E. Report at the end of each task in the format CLAUDE.md asks for (what was built, exact commands, what is mocked, known issues, checklist pass/fail).

## Owner answers (2 Dec)

1. Offering and service are the same thing: the service page is the offering page. No separate service-page layer.
2. Website column checks only the homepage and general pages (About, case studies).
3. Lost reasons and meeting types: not confirmed by sales; use the proposed lists as editable defaults.
4. Capture stays demo-only (synthetic data) until a paid Gemini key; revisit later.
