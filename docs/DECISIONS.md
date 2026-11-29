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

## Open questions
- Written confirmation from organisers: pre-built code allowed; can a non-participant (Omkar) contribute code?
- Test sender mailbox for the demo (Gmail on indexnine.com is simplest).
- Visitor identification (company level only?), referral rewards, partner access: after the hackathon.
