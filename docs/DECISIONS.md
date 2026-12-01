# Decisions log

Add a row for every small decision you make. Ask the team before changing anything marked Decided.

| # | Decision | Status | Choice | Date |
| --- | --- | --- | --- | --- |
| D1 | Agent runtime language | Open (recommended) | TypeScript everywhere; Omkar may propose Python workers; ask before choosing Python | 29 Nov |
| D2 | Background jobs | Decided | Postgres `jobs` table + scheduled worker route; check Vercel function limits in current docs | 29 Nov |
| D3 | LLM provider | Decided | Gemini behind an `LLMProvider` interface; Flash-Lite for extraction, Flash for drafting; Claude via MCP connector for deep work; no Gemini 4 Carbon | 29 Nov |
| D4 | Email | Decided | `MailProvider` interface; Gmail API for indexnine.com (Google Workspace); Microsoft Graph for indexnine.tech and indexninetech.com (Microsoft 365); hackathon uses one test mailbox | 29 Nov |
| D5 | Slack | Deferred | After the hackathon; email cards as fallback | 29 Nov |
| D6 | LinkedIn | Decided | No automation; manual tasks with copy-and-open | 29 Nov |
| D7 | Web research | Decided | Firecrawl (scrape, map, search); extraction done by Gemini, not Firecrawl's JSON add-on | 29 Nov |
| D8 | Demo offer | Decided | OutSystems and Legacy Exit first; AI-First Testing second | 29 Nov |
| D9 | Auth | Decided | One login: Supabase Auth with Google, restricted to indexnine.com; admin is a role | 29 Nov |
| D10 | Design system | Decided | Copy Indexnine tokens; port only the components we use, keeping their names | 29 Nov |
| D11 | Mail connectors | Decided | Two adapters (Gmail, Graph) behind one interface | 29 Nov |
| D12 | Data | Decided | Synthetic CRM data only; repo is public | 29 Nov |
| D13 | Apollo | Decided | Data source only (search, enrich); no Apollo sequences; email-only enrichment by default; enrich after research passes | 29 Nov |
| D14 | Semrush | Decided | SEO and AI-visibility source (plan includes AI Visibility toolkit); after the hackathon | 29 Nov |
| D15 | CRM | Decided | Build our own CRM (Dreamteam-style self-updating; Attio-style objects and views) | 29 Nov |
| D16 | Qualification | Open | BANTT (current handoff format) vs MEDDPICC; default BANTT | 29 Nov |
| D17 | Offer names | Open | Plain names in PRODUCT.md, pending marketing manager confirmation | 29 Nov |
| D18 | KPI | Decided | Rank 4 (Sales and Marketing), 5 (Business growth), 6 (External content) | 29 Nov |
| D19 | Website | Decided | WordPress; Content Studio creates drafts via WordPress REST API with an application password (after the hackathon) | 29 Nov |
| D20 | C-level inboxes | Decided | Not connected; their activity is captured via colleagues' calendars, campaign sender mailboxes, and optional BCC logging | 29 Nov |
| D21 | Local dev sign-in | Decided (small) | Email + password sign-in for synthetic users in `scripts/dev-users.sql`, only when `NEXT_PUBLIC_DEV_LOGIN=true` and not in production; lets roles and RLS be tested without Google OAuth credentials. Hosted projects use Google only. **30 Nov (temporary, owner's request):** `PASSWORD_LOGIN=true` turns on email + password sign-in on the hosted site too, with shared demo accounts from `npm run demo:users` (password in `DEMO_PASSWORD`, never committed), so anyone given the password can see the site. To revisit before real use | 29 Nov |
| D22 | Supabase key names | Decided (small) | Accept the new `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` and the legacy `ANON_KEY` / `SERVICE_ROLE_KEY` names | 29 Nov |
| D23 | Kill switch permissions | Decided (small) | Any member can turn it ON (safety first); only admin or manager can turn it OFF; both write `events`. ON freezes queued `touches` | 29 Nov |
| D24 | Seed domains | Decided (small) | Every synthetic company uses the reserved `.example` TLD so no seeded domain can belong to a real company | 29 Nov |
| D25 | OutSystems core question stage | Decided (small) | `runs_outsystems` runs at stage 1 (careers scrape + Apollo technologies + one search) so stage 2 never spends on accounts with no platform evidence | 29 Nov |
| D26 | Home routing | Decided (small) | First match: manager, campaigns, content, design (Content Home until a Design queue exists), seller, leadership; admin-only users get the Manager Home; no role → `/no-access` | 29 Nov |
| D27 | Cost visibility | Decided (small) | `spend_ledger` and `budgets` are admin-only by RLS; `research_answers.cost` is hidden by column grant and read server-side for admins only | 29 Nov |
| D28 | KPI source | Decided (small) | KPI funnel counts `events` of kinds `kpi.signal`, `kpi.icp_qualified`, `kpi.contacted`, `kpi.engaged`, `kpi.meeting`, `kpi.qualified_outcome`; past waves 1 and 2 are seeded as the baseline (MOCK) | 29 Nov |
| D29 | Allowed domain | Decided (small) | Enforced three times: Google `hd` hint, `/auth/callback` check against `ALLOWED_EMAIL_DOMAIN`, and an `auth.users` trigger reading `system_state.allowed_email_domain`. Both are a comma-separated list; default `indexnine.com,gmail.com` so any Gmail account can sign in (30 Nov). The `hd` hint is sent only when a single Workspace domain is allowed | 29 Nov |
| D30 | Roles for new users | Decided (small) | New users get no role; an admin grants one (`npm run grant-role` or Admin screen). Users without a role see nothing (RLS) | 29 Nov |
| D31 | Worker trigger | Decided (small) | Vercel Hobby cron runs at most daily, so: (a) "Run research" drains jobs right away with Next `after()`; (b) Supabase `pg_cron` + `pg_net` POSTs `/api/worker` every minute in hosted environments (see README); (c) "Process now" button. `maxDuration` 60 s with a 50 s drain deadline (conservative; not verified against current Vercel limits) | 29 Nov |
| D32 | Apollo prospect flow | Decided (small) | Company search (1 credit/page) → add selected companies, enriching each new one once (1 credit) for headcount, industry, technologies → research → only then free people search and email-only enrichment for chosen contacts (research first, enrich second, D13) | 29 Nov |
| D33 | Grounding check | Decided (small) | An extracted answer whose URL is not among the provided sources becomes Unknown; one whose quote is not found on the cited page is capped at confidence 40 and needs review (Gate 3) | 29 Nov |
| D34 | Gemini model defaults | Decided (small) | `gemini-3.5-flash-lite` (extraction, classification) and `gemini-3.8-flash` (drafting), read from the Gemini models page on 29 Nov; overridable with `GEMINI_MODEL_EXTRACT` / `GEMINI_MODEL_DRAFT`. Ledger records paid-tier USD so budgets reflect production cost | 29 Nov |
| D35 | Hackathon send safety | Decided (small) | Every send is redirected to `TEST_RECIPIENT_MAILBOX`; the intended contact is recorded on the touch (`to_email`) and the actual address in `delivered_to`. Sending refuses to run without a test mailbox unless `ALLOW_REAL_RECIPIENTS=true` | 29 Nov |
| D36 | Reply classification | Decided (small) | Deterministic rules first (bounce, unsubscribe, out-of-office, not interested, later, interested), Gemini only for the rest; without a key the reply is stored as "needs classification" | 29 Nov |
| D37 | Approver | Decided (small) | The approver is the campaign owner (named sender) or their delegate (`delegations.scope` starting `approve:outbound`); others see Nudge, logged as an event (Slack deferred, D5) | 29 Nov |
| D38 | MOCK mail provider | Decided (small) | `MAIL_PROVIDER=mock` for local development and tests; touches sent with it are labelled "MOCK: not delivered"; "Simulate reply" exists only with it in development | 29 Nov |
| D39 | MCP auth | Decided (small) | Per-user connector tokens (`gtm_…`, SHA-256 hashed in `mcp_tokens`), accepted in the URL path (`/api/mcp/<token>`, for connectors without custom headers) or as a Bearer header; stateless Streamable HTTP. OAuth can replace it later | 29 Nov |
| D40 | KPI meeting and qualified outcome | Decided (small) | A meeting activity on a contacted account = `kpi.meeting`; a new deal (stage Qualified meeting, SQL) on it = `kpi.qualified_outcome` (DB triggers) | 29 Nov |
| D41 | Eval 15 | Decided (small) | Calls the real Gemini model; without `GEMINI_API_KEY` it is reported SKIPPED, never PASS | 29 Nov |
| D42 | Static screens | Decided (small) | Content, Seller and Leadership Homes and the Inbound, Content Studio and Referrals engines are static mockups with a visible "Static mockup (roadmap)" notice; possibly-real names from the mockups were replaced with fictional ones. **30 Nov:** they are clickable. The export crawls every state of each mockup (tabs, opened cards) and the screen switches between them; actions the design does not implement (New brief, Log a referral, Nudge, ...) show a "roadmap, not built yet" notice | 29 Nov |
| D43 | Email chat | Decided (small) | A side panel (top bar, "Email chat") reads the test sender mailbox, only messages with the Gmail label `GMAIL_CHAT_LABEL` (default `gtm-test`), because only synthetic data may go to the Gemini free tier. Polls Gmail every 30 s while the panel is open and the tab visible; Gemini is called for a question and to summarise newly seen mail. It gets a short platform description from public repo docs. Read only, no model tools, `can.operate` roles, nothing stored. **30 Nov review:** the label is matched by exact name and filtered by label ID (a `label:` search also matches look-alike labels); off unless `EMAIL_CHAT_ENABLED=true`; with `EMAIL_CHAT_USERS` (comma-separated emails) only those accounts, otherwise off while `PASSWORD_LOGIN=true` (shared demo accounts must not read the mailbox or spend quota); ids already summarised are kept in the browser's localStorage, so reopening the panel or opening more tabs does not summarise the same mail again; unexpected provider errors are logged on the server, not shown | 1 Dec |
| D44 | Ask model | Decided (small) | Ask (top bar) uses the extraction model (`GEMINI_MODEL_EXTRACT`, Flash-Lite), like the Email chat: it gives short answers over records it is given, it does not draft. On 1 Dec the drafting model `gemini-3.8-flash` answered every free-tier call with 503 "high demand", so Ask always failed and showed the raw provider JSON. Provider errors are now logged on the server and the panel shows a plain message | 1 Dec |

## Open questions
- Written confirmation from organisers: pre-built code allowed; can a non-participant (Omkar) contribute code?
- Test sender mailbox for the demo (Gmail on indexnine.com is simplest).
- Visitor identification (company level only?), referral rewards, partner access: after the hackathon.
