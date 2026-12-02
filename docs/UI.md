# UI

## Where the designs are

- `design/screens/*.dc.html`: the clickable mockups (17 screens + 3 shared parts), written in a canvas component format (`<x-dc>`, `<sc-for>`, `<sc-if>`, `<dc-import>`, a `renderVals()` class). They are a **visual and content reference**, not code to copy. Rebuild them as React components in the app.
- `design/screens/canvas.json`: which screen belongs to which group.
- An editable copy also exists as a Lovable project (owned by the team; ask Mauli for the link).
- Mockup data is synthetic. Real data comes from the database.

## Screens

| File | Screen | Build for hackathon? |
| --- | --- | --- |
| `Main.dc.html` | Start page (index of screens) | No |
| `Sidebar.dc.html`, `TopBar.dc.html`, `AskPanel.dc.html` | Shared shell | Yes (Ask panel: basic version) |
| `Home-Manager.dc.html` | Manager Home | Yes (targets, KPI funnel, campaign scoreboard) |
| `Home-Campaign.dc.html` | Campaign Home (task queue) | Yes |
| `Home-Content.dc.html`, `Home-Seller.dc.html`, `Home-Leadership.dc.html` | Other Homes | Static placeholders |
| `Inbox.dc.html` | Inbox with evidence and guards | Yes |
| `Outbound-Campaigns.dc.html` | Campaigns list + new campaign panel | Yes |
| `Outbound-Campaign.dc.html` | Campaign detail: recipe, research table, gates, sequence, results | Yes (the centrepiece) |
| `Outbound-Prospect.dc.html` | Apollo prospect search with credit cost | Yes |
| `CRM-Accounts.dc.html` | Accounts table with lifecycle views | Yes |
| `CRM-Account.dc.html` | Account record with brief, timeline, BANTT, Ask open | Yes (timeline + research tab) |
| `CRM-Pipeline.dc.html` | Deals kanban | Basic |
| `Brain.dc.html` | Proof vault with stale and conflicted states | Yes (needed by guards) |
| `Admin-Integrations.dc.html` | Integrations, autonomy levels, evals | Basic (budgets, kill switch) |
| `Inbound.dc.html`, `Content-Studio.dc.html`, `Referrals.dc.html` | Engines | Static, roadmap |

The Outbound workspace (`/outbound`: Home, People, Companies, Lists, Sequences, Approvals, Replies, Tasks, Analytics) has no mockup in `design/`. Its plan, components and rules are in `docs/phases/PHASE_OUTBOUND_UI.md`. The campaigns list is now at `/outbound/campaigns`.

## Changes since the mockups (apply in the real build)

- Show plain offer names (see `PRODUCT.md`), not A1 to B3 codes. Breadcrumb `Offer › Campaign › Sub-campaign` on every campaign view.
- Cost widgets (Apollo credits, Firecrawl credits, AI spend) only for the Admin role.
- Gemini cost cap is per month (default $10), not per day.

## Design system (Indexnine Design System v1.0)

The full system (142 components, guidelines) is held by the team outside this public repo; ask Mauli for it. Core tokens to use:

| Token | Value | Use |
| --- | --- | --- |
| `--brand-primary` | `#505cfd` | Primary buttons, links, focus, selected nav |
| `--brand-primary-hover` / `-active` | `#4652e8` / `#3b46d1` | Button states |
| `--brand-deep` | `#2530b0` | Selected text on soft tint, strong accents |
| `--brand-primary-soft` | `#eef0ff` | Selected rows and nav items |
| `--brand-purple` | `#9c43fe` | Small highlights only |
| `--neutral-25` | `#fafafc` | App background |
| `--neutral-0` | `#ffffff` | Cards, inputs |
| `--neutral-50` | `#f4f5f8` | Table headers, wells |
| `--neutral-100` | `#eaecef` | Secondary buttons, hover |
| `--neutral-500` | `#68737d` | Muted text |
| `--neutral-700` | `#3c4257` | Body text |
| `--neutral-900` | `#1a1f36` | Headings, strong text |
| success fg / bg | `#156b42` / `#eaf8f1` | Pass, live |
| warning fg / bg | `#945b00` / `#fff6e5` | Review, stale |
| error fg / bg | `#b92525` / `#fdecec` | Blocked, fail |
| info fg / bg | `#1d58a8` / `#eaf2fd` | In progress |
| Data viz | `#505cfd`, `#9c43fe`, `#10b981`, `#f59e0b`, `#ef4444`, `#06b6d4` | Chart series only, in order |
| Fonts | Montserrat (headings 600/700), Inter (body 400/500/600) | |
| Borders | `1px solid rgba(60,66,87,.12)`, radius 8px cards, 5px buttons | |
| Layout | Sidebar 240px, top bar 56px, content max 1240px, 24px padding | |

Design system components to port (keep their names): AppShell, Sidebar, TopBar, PageHeader, Tabs, DataTable, FilterBar, SavedViews, KpiCard, StackedBarChart, StatusBadge, Tag, Button, IconButton, Drawer, Modal, Toast, EmptyState, Skeleton, EvidencePanel, Citation, ConfidenceIndicator, ApprovalFlow, AgentPlan, AgentStatus, AutonomyControl, AssistantPanel, PromptComposer, RecordHeader, Timeline, ActivityLog, Stepper, BulkActionBar, RoleMatrix.

Accessibility: real buttons and links, labels on inputs, 4.5:1 text contrast, never colour alone for status (pair with a word).
