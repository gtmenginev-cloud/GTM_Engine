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

- [ ] `APOLLO_MODE` selects mock or live; live throws a clear not-connected error and makes no request
- [ ] Apollo types use only documented field names
- [ ] About 40 people and 15 companies in the ICP, all fictional, marked `MOCK:`
- [ ] Research items carry source, confidence, fetched date and gate status; flagged items show the reason
- [ ] The nine screens exist under `/outbound` with a sub-nav; the old screens still work
- [ ] People: all nine filters, search, sort, pages, selection, column picker, saved searches, three bulk actions
- [ ] Email and phone are masked until Reveal, which shows its credit cost
- [ ] Companies: drawer with four tabs; blocked accounts show badge and reason
- [ ] Sequences: stats, step editor (email, call, LinkedIn task, wait), enrolled contacts, per-step stats
- [ ] Approvals: full card, approve, edit then approve, reject with a reason; replies show the original beside the draft
- [ ] Approve sends nothing and says so; the kill switch is in the Outbound header
- [ ] Replies, Tasks and Analytics work as described
- [ ] Every screen has loading, empty and error states
- [ ] Keyboard and screen-reader basics: labels, focus handling, `aria-sort`, live regions
- [ ] Light and dark both work on every `/outbound` route
- [ ] Type-check, lint, unit tests and build pass; no console errors on any route
