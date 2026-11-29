# Phase 3: Claude connector, KPI, evals — plan and report

## Plan
| Path | Why |
| --- | --- |
| `app/api/mcp/[[...token]]/route.ts`, `lib/mcp/*` | Remote MCP server with the tools in RESEARCH_ENGINE.md; per-user tokens; role checks; no send tool |
| `lib/kpi/funnel.ts`, `components/home/KpiPanel.tsx` | KPI funnel (signals → qualified outcome) from `events`, baseline = past waves |
| `supabase/migrations/*_kpi_triggers.sql` | Meetings and qualified outcomes from CRM activity and deals |
| `evals/*` | 15 golden cases over the production gate, guard, classifier and extractor code; `npm run evals` |
| Homes, CRM, Brain, Admin, Ask | The "build for real" screens from PRODUCT.md hackathon scope |

## What was built
- MCP server: `list_campaigns`, `search_accounts`, `get_account`, `get_research_recipe`, `add_account_to_campaign`, `save_research_answers` (marked by Claude; quote and URL required; overrides kept; pass rules and gates re-run), `list_proof_items`, `create_draft` (to the Inbox, guarded), `log_note`. Tokens are created in Admin › Integrations.
- KPI panel on the Manager Home (before vs now, conversion, engaged rate, research time per account) and a data-driven Campaign Home task queue.
- 15 golden evals; Admin › Guardrails shows the last run.
- CRM: accounts with saved lifecycle views, account record (brief, timeline, people and committee, signals, research, campaigns and gates, deal with BANTT required to leave Discovery, log note and meeting), people, deals kanban.
- Brain: proof vault with stale and conflicted states, re-verify, retire, add; ICPs, personas, competitors, voice rules.
- Admin: integration status, spend and budgets, alerts, resume jobs, autonomy levels, connector tokens.
- Ask: role-scoped questions over the current screen and named accounts, with links to the records used.

## How to verify
```bash
npm run evals                 # 14 of 15 pass, #15 SKIPPED without GEMINI_API_KEY
npm run test:integration      # includes "KPI panel equals SQL counts over events"
npm run dev &
npx tsx --conditions=react-server scripts/smoke/mcp.ts    # SDK client against /api/mcp
```
In Claude: Admin › Integrations › Create my connector token → add `https://<public app URL>/api/mcp/<token>` as a custom connector → "Research <company> with the OutSystems recipe for FinTech wave 3".

## Mocked
- Eval fixtures are synthetic. MCP verified with the official SDK client over HTTP, not from Claude itself (needs a public URL).
- Ask and the LLM judge need `GEMINI_API_KEY`; without it they say so.

## Known issues
- Claude connector not tested inside Claude (localhost is not reachable from Claude). Team plans need an Owner to add it.
- Static screens (see D42) are not live.

## Acceptance
| Criterion | Result |
| --- | --- |
| In Claude, "research <company> with the OutSystems recipe" writes answers marked "by Claude" | PASS over the MCP protocol with the SDK client (`scripts/smoke/mcp.ts`); NOT VERIFIED inside Claude (needs a deployed URL) |
| KPI panel numbers match SQL counts over `events` | PASS (`tests/integration/kpi.test.ts`) |
| `npm run evals` passes 15 of 15 | 14 of 15 PASS, 0 fail, #15 SKIPPED: it needs `GEMINI_API_KEY` to call the real model |
