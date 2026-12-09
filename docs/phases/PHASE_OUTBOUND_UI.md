# Outbound workspace UI: plan and report

Frontend of the Outbound section: an Apollo-like workspace that is denser than our other screens but calm. **Frontend only.** Every new
screen reads from typed providers that return MOCK data today. When Apollo is connected, the live provider replaces the mock and the
screens do not change.

Written before any code, 2 Dec 2026. The report is at the bottom.

## 1. Starting point

| Found | What it means for this phase |
| --- | --- |
| `/outbound` is the Campaigns list | It becomes the workspace Home. Campaigns move to `/outbound/campaigns`. Campaign detail keeps `/outbound/[id]` |
| `/outbound/sequences` and `/outbound/tasks` read the real database | The live rows stay on those pages, in their own labelled card under the new mock workspace. Nothing live is removed |
| `lib/providers/people/apollo.ts` is a real Apollo client used by the campaign flow (company search, enrich) | Untouched. The new `lib/providers/apollo/` is separate. Merging them is a later, deliberate step |
| `lib/guards/deterministic.ts` is pure | Reused as is for the rules checks on mock drafts, so an edited draft gets a real check, not a canned answer |
| The top bar has a real kill switch (`setKillSwitch`, `system_state`) | The Outbound header toggle uses the **same** switch. A second, pretend kill switch would be unsafe |
| There is no dark theme anywhere | Added as tokens, scoped to `/outbound` (section 5) |
| There is no lint setup | ESLint added (section 7) |
| `PHASE_OUTBOUND_APPROVAL.md` (untracked, plan only, waiting for the owner) | Its names are reused: `triage_label`, `draft_subject`, `draft_body`, `sources`, `model`, `approved_not_sent`. None of its backend is built here |

## 2. Routes

| Route | Screen | Data |
| --- | --- | --- |
| `/outbound` | Home: pipeline tiles, pending approvals (count and top 3), new signals, sequence performance | mock |
| `/outbound/people` | Filters, search, table, column picker, saved searches, bulk actions, Reveal | mock |
| `/outbound/companies` | Same pattern; a row opens the company drawer (Overview, People, Research, Activity) | mock |
| `/outbound/lists`, `/outbound/lists/[listId]` | All lists; members of one list | mock |
| `/outbound/sequences`, `/outbound/sequences/[sequenceId]` | List with stats; step editor, enrolled contacts, per-step stats | mock + live card |
| `/outbound/approvals` | Queue of AI drafts | mock |
| `/outbound/replies` | Reply list, triage labels, thread, linked draft | mock |
| `/outbound/tasks` | Calls, LinkedIn steps, follow-ups | mock + live card |
| `/outbound/analytics` | Draft outcomes, sent, replies, meetings, by sequence and by week | mock |
| `/outbound/campaigns` | Existing campaigns list (moved) | live |
| `/outbound/[id]`, `/outbound/prospects`, `/outbound/deliverability` | Existing screens, now inside the shared Outbound header | live |

Sub-nav: Home, People, Companies, Lists, Sequences, Approvals, Replies, Tasks, Analytics, then a divider and the live engine screens:
Campaigns, Prospect search, Deliverability.

## 3. Data layer

| Path | Why |
| --- | --- |
| `lib/providers/apollo/types.ts` | Apollo request and response types, field names copied from docs.apollo.io (read 2 Dec 2026, page named per type) |
| `lib/providers/apollo/provider.ts` | `ApolloProvider` interface: people and organization search, enrichment, job postings, news, accounts, contacts, deals, lists, sequences, emails, tasks, calls, analytics |
| `lib/providers/apollo/mock.ts`, `fixtures/*.ts` | `MOCK:` 15 companies and 40 people, all fictional, `.example` domains, 555-01xx phones |
| `lib/providers/apollo/live.ts` | Stub. Every method throws `ApolloNotConnectedError`. Makes no network call |
| `lib/providers/apollo/index.ts` | `APOLLO_MODE=mock|live`, default `mock` |
| `lib/providers/research/*` | `ResearchProvider` (mock): clients, jobs, news, tech; each with `source_url`, `confidence`, `fetched_at`, `gate_status`, `gate_reason` |
| `lib/providers/approvals/*` | `ApprovalsSource` (mock): email drafts, reply drafts, reply threads, decided-draft history |
| `lib/providers/workspace/*` | `WorkspaceSource` (mock): what GTM Engine itself knows, so a page view never spends credits: cached company facts, blocked accounts, sequence steps |
| `lib/outbound/workspace/*` | Screen loaders and pure helpers: raw provider types to row types, filters, sequence-step conversion, draft checks, mock state reducer |
| `lib/actions/outbound-workspace.ts` | Server actions: company and person detail, reveal, run research. Role checked; emails reach the browser only after Reveal |

Facts from the Apollo docs that shape the screens:
- People search is free but returns an obfuscated last name and `has_email` only, with no seniority, department or location text. The table
  fills those from the title, from cached company facts, or after Reveal, and shows a dash otherwise.
- People search has no sort and no department parameter. A page loads up to 100 hits; department, sorting and paging work on those.
- Company search, job postings and news cost 1 credit a page, so screens never call them on load. The Companies table reads cached facts.
- Reveal: email 1 credit, phone 8 credits. A contact already saved in Apollo is 0 for email.
- No documented endpoint reads the steps of a sequence, and D13 says Apollo is a data source only. Steps come from `WorkspaceSource`.
- Opens and clicks are never shown (existing rule: scanners inflate them).

**Mock state.** Approve, reject, add to list, complete task and similar change state in the browser only (React context plus
`localStorage`), through one pure reducer. "Reset mock data" in the header clears it. Connecting a backend means replacing that one file.

## 4. Components

`components/outbound/ws/`: `DataTable`, `FilterSidebar`, `EntityDrawer`, `ApprovalCard`, `SequenceStepEditor`, `RevealButton`,
`GateResultList`, `SourceLink`, `BulkActionBar`, `OutboundHeader`, charts (`StackedBars`, `MiniColumns`, plain SVG), `Skeletons`, `ErrorState`,
one client component per screen, and `workspace.css`.

Extended, not duplicated: `Drawer` (focus handling, width), `PageHeader`, `SectionCard`, `StatTile`, `StatusBadge`, `Tag`, `Button`,
`EmptyState`, `ConfidenceIndicator`. `TopBar`'s kill switch is extracted to `components/shell/KillSwitch.tsx` and shared.

## 5. Themes

- Light stays exactly as it is. Dark is a second set of token values that applies while an Outbound page is open and the user picked dark.
- Scope is `/outbound` only, because the other screens use hard-coded light colours. The choice is kept in a cookie so the server renders
  it without a flash. Default: light.
- `components/design.tsx` and the existing Outbound files move from hex values to the tokens with the same values, so light is unchanged.
- Chart colours: blue, green, amber from the design-system series. Purple is skipped next to blue: the colour-blind check gives a difference of 0.8 (needs 8).

## 6. Safety

- No Apollo, Gemini, Firecrawl or mail call is made by any new screen.
- Approve never sends. It sets `approved_not_sent` in mock state and shows "Sending is disabled (SEND_ENABLED=false)".
- `SEND_ENABLED` is documented in `.env.example`, but **the existing Inbox does not check it yet** (that is step A0 of the approval plan).
  The Approvals screen says so, so nobody reads the notice as covering the Inbox.
- Approve is refused while the kill switch is on, while a check fails, and while a draft still has an open gap such as `[confirm: date]`.
- Email and phone are masked; nothing is revealed without a click on a button that shows its cost. Reveal is off for blocked accounts.
- Blocked accounts cannot be added to a sequence or researched; the reason is shown.

## 7. Checks

| Path | Why |
| --- | --- |
| `tests/unit/outbound-*.test.ts` | Provider selection and live stub, fixture rules, filters, step conversion, draft checks, mock state reducer |
| `scripts/smoke/ui-outbound.ts` | Browser: every route in light and dark, no console errors, the main interactions, axe-style label checks |
| `eslint.config.mjs`, `npm run lint` | The repo had no linter; Next 16 removed `next lint` |

## 8. Order of commits

1. Plan. 2. Dark tokens and token clean-up. 3. Shared kill switch and drawer. 4. Apollo types, mock, live stub. 5. Research, approvals,
workspace sources. 6. Loaders, reducer, actions, tests. 7. Layout, header, nav, campaigns move. 8. Reusable components. 9. Screens, one commit
each. 10. ESLint. 11. Smoke test. 12. Decisions, `.env.example`, report.

## 9. Acceptance checklist

- [x] PASS: `APOLLO_MODE` selects mock or live; live throws a clear not-connected error and makes no request
- [x] PASS: Apollo types use only documented field names
- [x] PASS: About 40 people and 15 companies in the ICP, all fictional, marked `MOCK:`
- [x] PASS: Research items carry source, confidence, fetched date and gate status; flagged items show the reason
- [x] PASS: The nine screens exist under `/outbound` with a sub-nav; the old screens still work (opened without errors; their buttons were not re-tested)
- [x] PASS: People: all nine filters, search, sort, pages, selection, column picker, saved searches, three bulk actions
- [x] PASS: Email and phone are masked until Reveal, which shows its credit cost
- [x] PASS: Companies: drawer with four tabs; blocked accounts show badge and reason
- [x] PASS: Sequences: stats, step editor (email, call, LinkedIn task, wait), enrolled contacts, per-step stats
- [x] PASS: Approvals: full card, approve, edit then approve, reject with a reason; replies show the original beside the draft
- [x] PASS: Approve sends nothing and says so; the kill switch is in the Outbound header
- [x] PASS: Replies, Tasks and Analytics work as described
- [x] PASS: Every screen has loading, empty and error states (empty and not-connected states were opened; the shared `loading.tsx` and `error.tsx` were not forced)
- [x] PASS: Keyboard and screen-reader basics: labels, focus handling, `aria-sort`, live regions
- [x] PASS: Light and dark both work on every `/outbound` route
- [x] PASS: Type-check, lint, unit tests and build pass; no console errors on any route

## 10. Phase report (2 Dec 2026)

**Built.** The nine workspace screens, the shared header (theme, mock tag, kill switch), typed providers with mock data, a live stub, and
ESLint. Changes from the plan: charts are plain HTML columns, not SVG (`charts.tsx`), so labels keep their size; small parts such as
`GateResultList` and `SourceLink` share `bits.tsx`; companies have no "Add to sequence" because a sequence holds people.

**Run and verify.**

```bash
npm install
npm run db:start          # local Supabase; first time also: npm run db:reset
npm run dev               # http://localhost:3000/outbound, sign in as dev.campaigns@indexnine.com / devpassword
npm run typecheck && npm run lint && npm run test:unit && npm run build
npx tsx scripts/smoke/ui-outbound.ts     # with the dev server running; refuses to run against a non-local Supabase
APOLLO_MODE=live npm run dev             # the Apollo screens explain that Apollo is not connected
```

Results: typecheck pass; lint 0 errors and 10 warnings (all in older files); 97 of 97 unit tests (21 new); build pass; smoke 71 of 71 on
the dev server and 71 of 71 on the production build. The smoke test opens 15 routes in light and dark and fails on any console error.

**Mocked.** All of it is marked `MOCK:` in code.

- People, companies, jobs, news, deals, lists, sequences, emails, tasks, calls and reports (`lib/providers/apollo/fixtures`).
- Research facts and Run research. No page is read and no model is called.
- AI drafts, reply threads, triage labels, model names and past decisions. The proof items the drafts
  cite (`MOCK-1` to `MOCK-3` in `lib/providers/approvals/mock.ts`) are demo text, not Brain records. Do not reuse them in real copy.
- Reveal, and the credit counter. Nothing is charged.
- Every change a person makes lives in that browser only.

**Real.** The rules checks on drafts (the platform's own guards), the kill switch, roles, and the two "live database" sections.

**Known issues.**

1. `SEND_ENABLED` is not read by any code. The workspace cannot send, but the existing Inbox can (step A0 of the approval plan).
2. The task asked for Apollo sequences; D13 says Apollo is a data source only, and no documented endpoint reads sequence steps. Steps therefore
   come from `WorkspaceSource`. Decide before connecting whether sequences live here or in Apollo.
3. Live people search gives an obfuscated last name and no location, seniority or department. Those columns are read from the title and
   from stored company facts, and show a dash when unknown. Department filters the first 100 hits only.
4. Live phone reveals arrive later through a webhook that does not exist yet. The button handles "waiting".
5. The number "+ n added here" on Lists and Sequences also counts people who were already members; the detail page does not.
6. Dark theme covered `/outbound` only; since 9 Dec it is app-wide (D57). The local dates are shown in UTC.
7. Keyboard, labels, focus and contrast were checked by script and by eye, not with a screen reader.
8. If `npm run dev` hangs on "Compiling", stop it and delete `.next/dev`. A dev server that was killed left a broken cache once.
9. `PHASE_OUTBOUND_APPROVAL.md` is still untracked and untouched; its proposed decision numbers (from D56) must shift to D71 or later (D64 to D70 are the n8n bridge).
