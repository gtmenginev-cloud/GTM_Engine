# Product

## The problem

Indexnine's marketing team is four people (marketing manager, content lead, campaigns lead, designer) plus a web developer. Campaigns are single-threaded through one person. Lists live in Apollo, Sales Navigator, TheirStack and Excel. Research per account is manual. Opens and clicks are inflated by email security scanners, so they are not trusted. Past results: one outbound wave got 0 replies from 290 contacts; the next got 2 replies from 84. There is no CRM and no campaign-to-revenue attribution. Two of eight offers carry all outbound.

The hackathon KPI we target: **Campaign-to-Qualified-Outcome Conversion** (KPI 4). Fallbacks if needed: Qualified referrals logged per quarter (KPI 5), Employee-authored external content (KPI 6).

## Principles

1. Users never see "nodes" or "agents"; they see four engines, one Inbox, one CRM, one Brain and an Ask assistant.
2. One shared pipeline powers every engine: Signal, Play, Artifact, Guards, Inbox, Execute, Event.
3. Nothing leaves the company without a named human approving it in the Inbox, with its evidence beside it.
4. Every number in anything external maps to a verified proof item with a source.
5. Replace a tool or spreadsheet per person; never add work. Zero data entry.

## Users and roles

| Person | Role in app | What they need first | Home |
| --- | --- | --- | --- |
| Neeraj, marketing manager | Manager, Admin | Are we on track, where are we leaking, what is waiting on me | Manager Home: targets, pipeline by source and offer, leaks, approvals, campaign scoreboard, coverage map |
| Mauli, campaigns and data | Campaigns, Admin | What do I work on today | Campaign Home: task queue (approve, replies, LinkedIn steps, leads, research review), new signals, CRM data health |
| Sanket, content and search | Content | What do I write, what is waiting on experts | Content Home: content pipeline, AI visibility (Semrush), pages to fix, SME requests, design requests |
| Designer, web developer | Design | Clear briefs | Design request queue |
| Sales reps, account managers, customer success | Seller | Context before calls, no CRM typing | Seller Home: meetings with pre-reads, deals at risk, drafted follow-ups, client health |
| CEO, CDO, CTO | Leadership (read-only) | One view; quick approvals of items under their name | Leadership Home; one-screen approval pages. Their inboxes are NOT connected (they declined). |
| SMEs and referrers | Contributor | Two minutes, never a blank page | No app Home: email or Slack links to single-purpose pages |

Costs (Apollo credits, Firecrawl credits, AI spend) are visible only to the Admin role.

## Offer names (show these; hide the A1 to B3 codes)

| Code (DB only) | Name in UI | Family | Buyer trigger |
| --- | --- | --- | --- |
| A1 | Managed Engineering | AI for your product | "Run all or part of our tech for us" |
| A2 | New Product Build | AI for your product | "We need a new product, fast" |
| A3 | AI-First Testing | AI for your product | "We ship faster than we can test" |
| A4 | OutSystems and Legacy Exit | AI for your product | "Our legacy or low-code platform blocks us" |
| A5 | SNAP Platform | AI for your product | "Give our own team the platform" |
| B1 | AI Readiness Assessment | AI in your business | "Everyone says do AI; nobody says where" |
| B2 | One-KPI AI Program | AI in your business | "Make sales, finance or ops measurably better" |
| B3 | AI Agents and Data | AI in your business | "Automate a custom job on our systems" |

Names are proposals pending the marketing manager's confirmation; keep them in one config/seed table so renaming is one change. Campaigns always show a breadcrumb: `Offer › Campaign › Sub-campaign` (e.g. `AI-First Testing › US FinTech › Credit unions, wave 1`).

## Modules

### Sidebar
Home (per role) · Inbox · ENGINES: Content Studio, Inbound, Outbound, Referrals · CRM: Accounts, People, Deals · BRAIN: Offerings and proof, ICPs and competitors · ADMIN: Integrations, Guardrails and evals. Top bar: offer scope selector, search, Ask, Kill switch, person menu.

### Outbound (hackathon core)
Campaigns list; campaign detail with tabs Brief and recipe, Research table, Accounts by gate, Sequence, Results; Apollo prospect search (shows credit cost before enrich; blocks clients, partner-locked and do-not-contact); Tasks; Sequences; Deliverability. See `RESEARCH_ENGINE.md`.

### Inbox
All drafts waiting on a human, grouped (e.g. a cohort of 12 step-1 emails). Detail: draft, evidence (each claim to source URL or proof ID), guard checklist, confidence, Approve / Edit / Reject with reason. Items addressed to someone else show a Nudge instead of Approve.

### CRM (modelled on Dreamteam's self-updating CRM; data model like Attio)
Objects: Accounts, People, Deals, Partners, Referrals, Activities, Lists. Account record: header (lifecycle, offer interest, tier, owner, lock), AI brief (why now, last touch, next step), tabs Timeline, People and committee, Signals, Warm paths, Research, Content engaged; side panel with deal and BANTT. Deal stages: Qualified meeting (SQL), Discovery, Scoping, Proposal sent, Negotiation, Won or Lost; BANTT required to leave Discovery.

Lifecycle tag (one per account, auto-updated): Target, Engaged, Open opportunity, Current client, Past client, Lost, Partner, Competitor, Excluded. **Past client = billing stopped** (synthetic billing records). Locks: Partner-owned, Referral in progress, Client. Assignment rules (first match): existing owner, lock owner, offer owner, region, round robin.

### Ask
Chat panel on every screen. Reads CRM, Brain, campaigns, results and the current screen. Can answer with links to the records used, build lists and views, draft (to Inbox), start research, update fields after confirmation. Never sends anything externally. Role-scoped.

### Inbound (mostly mockup for the hackathon)
Leads inbox (routing, speed-to-lead, BANTT), Pages and SEO (GA4, Semrush), AI visibility (Semrush AI Visibility toolkit), Concierge, Visitors (company level only), Events, Directories.

### Content Studio (mockup for the hackathon; built after)
Organised around the content lead's seven jobs: strategy and calendar, blog rewriting (paste URL, fetch, rewrite to current positioning with fresh proof and GEO structure, diff view), social posts (one source, many voices; LinkedIn posting manual), case studies (interview kit, draft, client naming approval, new proof item), website copy (WordPress drafts via REST API, web developer publishes), decks and one-pagers (copy, then design request), SEO and GEO briefs from Semrush gaps.

### Referrals (mockup for the hackathon)
Five referrer types (employees, current clients, past-client champions, channel partners, investors and advisors). Lifecycle: Match found, Ask sent, Accepted or Declined, Intro made, Meeting, Opportunity, Won or Lost. Intros are logged automatically when sent from the referrer's mailbox or BCC'd to a tracking address; LinkedIn intros need a one-tap "Done".

## Hackathon scope

| Build for real | Clickable or static only | After the hackathon |
| --- | --- | --- |
| Google sign-in, roles, RLS | Homes other than Manager and Campaign | Content Studio workflows |
| CRM accounts, people, tags, timeline (synthetic) | Referrals | Referral engine with Slack |
| Research recipes (offer, campaign, sub-campaign) | Inbound, AI visibility | Inbound leads, Concierge |
| Research agent: Apollo + Firecrawl + Gemini, sourced answers | Content Studio | Sending at scale via Gmail and Microsoft 365 |
| 7 gates with reasons | Leadership Home | Visitor identification |
| Email drafts, Inbox approvals with evidence and guards | | Partner portal |
| Send to one test mailbox; read the reply | | |
| MCP server: research from Claude | | |
| KPI funnel before and after; 15 eval cases | | |
