# Research engine

The research engine is the hackathon centrepiece. Every offer, campaign and sub-campaign needs different research, so research is **configuration, not code**: the campaign owner edits recipes in the app, sees the cost per account before running, and every answer comes back with its source.

## Recipes inherit down three levels

| Level | Example | Adds |
| --- | --- | --- |
| Offer template | OutSystems and Legacy Exit | Base questions every campaign for this offer asks |
| Campaign | OutSystems and Legacy Exit › US mid-market | Overrides: region, revenue band, personas, exclusions; can disable or add questions |
| Sub-campaign | … › FinTech wave 3 | Segment questions (e.g. payments stack, compliance pressure) |

Resolution: `effective_recipe = merge(offer_template, campaign_overrides, subcampaign_overrides)`; later levels override by `question.key`; a question can be set `enabled: false` at a lower level.

## Research question schema (store as JSON, validate with zod)

```json
{
  "key": "runs_outsystems",
  "question": "Does this company run OutSystems?",
  "why": ["gate:icp_fit", "personalization:layer3"],
  "answer_type": "enum",
  "enum_values": ["Confirmed", "Likely", "No", "Unknown"],
  "sources": [
    { "kind": "apollo_field", "field": "technologies" },
    { "kind": "firecrawl_scrape", "target": "careers_page" },
    { "kind": "firecrawl_search", "query_template": "\"{company}\" OutSystems jobs" },
    { "kind": "csv_import", "dataset": "theirstack" }
  ],
  "extraction_instruction": "Answer Confirmed, Likely, No or Unknown. Quote the exact sentence that proves it and return its URL.",
  "pass_rule": { "in": ["Confirmed", "Likely"] },
  "stage": 2,
  "ttl_days": 90,
  "est_credits": { "firecrawl": 3, "apollo": 0 }
}
```

Every stored answer: `value`, `quote`, `source_url`, `confidence` (0 to 100), `retrieved_at`, `expires_at`, `cost` (credits and tokens), `overridden_by` (user id, if a human corrected it).

## Stages: cheapest first, stop at first failure

| Stage | What runs | Typical cost | Stops the account when |
| --- | --- | --- | --- |
| 0 Free checks | CRM history, exclusions (IT services, competitors, government, NGOs), client and partner locks, suppression list, Apollo search fields (headcount, industry, location, technologies) | 0 | Excluded, locked, wrong size or industry |
| 1 Cheap web | Firecrawl map of the company domain (1 credit), scrape careers page or about page (1 to 2) | 1 to 3 credits | Core question fails (e.g. no evidence of the platform) |
| 2 Full recipe | Firecrawl search (news, jobs, reviews; 2 credits per 10 results) and scrape of the top results; one Gemini Flash-Lite call extracts all answers with quotes | 6 to 9 credits | Pass rule fails |
| 3 Deep (human-triggered) | Claude via the MCP connector, for top-tier accounts only | 0 API cost (Claude seat) | n/a |

Before a run, show: accounts selected, stages to run, estimated credits and tokens, budget left. After a run, show actual spend.

## Sources

| Source | Gives | Access | Notes |
| --- | --- | --- | --- |
| Apollo | People, titles, seniority, headcount, industry, technologies | REST API; search does not use credits, enrichment does | Enrich work email only by default; never phone unless asked; enrich only after research passes (research first, enrich second) |
| Firecrawl | Company pages, careers, engineering blog, press, case studies, review pages; web and news search | REST API | 1 credit a page; search 2 credits per 10 results; avoid its JSON extraction add-on (+4 credits a page) |
| TheirStack, Sales Navigator | Technographics, lead lists | CSV import with column mapping | |
| Gemini with Google Search grounding | Fallback search | Paid tier only for Gemini 3 grounding allowance | Use Firecrawl search first |
| Semrush | Company web traffic, our AI visibility | Later | |
| LinkedIn | Profiles, posts | Not automated | Manual checks; Sales Navigator exports only |

## The 7 gates (an account cannot be contacted until all pass)

| Gate | Pass when | Fail reason examples |
| --- | --- | --- |
| 1 ICP fit | Industry, size, region match the campaign; revenue from a public source in band; not excluded; not a client; not partner-locked | "IT services firm", "Active client", "Partner-owned until 28 Feb", "Revenue only from Apollo" |
| 2 Why now | At least one signal under 60 days old | "No live signal; recheck weekly" |
| 3 Research complete | All stage-2 questions answered or explicitly Unknown; no low-confidence answer unreviewed | "2 low-confidence answers need review" |
| 4 Buying committee | Champion and economic buyer identified | "No economic buyer found" |
| 5 Contactable | Verified work email (not catch-all) for the chosen contacts | "Catch-all domain held back" |
| 6 Draft passes guards | All guards pass on the draft | "Cites stale proof PV-A4-01" |
| 7 Deliverability | Within per-inbox daily cap, bounce rate under threshold, kill switch off | "Daily cap reached" |

Each gate writes a row to `gate_results` with pass, fail or blocked and a human-readable reason. Nothing is dropped silently.

## Personalization: 5 layers for every draft

1. Persona lens (CTO vs VP Engineering vs Head of IT vs CFO).
2. Industry context.
3. The specific live signal, with its URL.
4. A relevant warm hook or Indexnine content piece, if any.
5. One matched proof item (anonymized as required) and a low-friction ask (e.g. a 2-week Sprint Zero).

Plain text, under 90 words, no banned phrases, no em dashes.

## Starter recipes to seed

### OutSystems and Legacy Exit (offer template)
1. Runs OutSystems? (Confirmed, Likely, No, Unknown). Pass: Confirmed or Likely.
2. App estate size (apps or modules, approximate).
3. Licence renewal clue (date or season), optional.
4. Revenue from a public source; pass $50M to $500M.
5. Migration intent: hiring for Java, .NET or cloud-native; new CTO in 90 days; cloud announcements.
ICP: 50 to 500 employees (50 to 1,000 outside the US), US first; exclude IT services, competitors, government, NGOs. Personas: CTO, CIO, VP or Director Engineering, Head of IT, CFO. Do not target OutSystems developers (use them only as a detection signal).

### AI-First Testing (offer template)
1. Release cadence (how often they ship).
2. QA team size and SDET or QA hiring.
3. Quality pain: app store or G2 reviews mentioning bugs, outages.
4. Test tooling in use (Selenium, Robot Framework, Cypress, manual).
5. Regulated industry? (FinTech, healthcare, credit unions).
Sub-campaign example, credit unions: digital banking platform in use; recent app releases and their ratings.

### AI Readiness Assessment (offer template, after the hackathon)
1. Board or CEO statements about AI. 2. New data or AI leader. 3. AI budget or initiative announced. 4. Delivery partner already named?

## MCP tools for Claude (deep research and drafting from Claude seats)

| Tool | Does |
| --- | --- |
| `search_accounts` | Find accounts by name, offer, lifecycle, signal |
| `get_account` | Account record with research answers, signals, people |
| `get_research_recipe` | Effective recipe for a campaign or sub-campaign |
| `save_research_answers` | Write answers with quote, source URL, confidence (marked "by Claude") |
| `list_proof_items` | Active proof items for an offer, with naming rules |
| `create_draft` | Create an email or post draft; it goes to the Inbox and through guards like any other |
| `log_note` | Add a note to an account timeline |

All tools enforce the caller's role. No tool can send anything externally.
