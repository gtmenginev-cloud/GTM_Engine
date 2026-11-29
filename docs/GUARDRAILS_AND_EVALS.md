# Guardrails, autonomy and evals

## Four rules that cover most edge cases
1. Check at send time, not only at draft time.
2. Any human edit re-runs the guards.
3. Never fail silently: every block shows its reason where the user looks.
4. One owner per account at a time (client, partner, referral, inbound locks block cold outbound).

## Guards (deterministic first, then LLM judge)

| Guard | Fails when |
| --- | --- |
| Proof lock | A number or claim in the draft does not map to an active proof item or a signal URL |
| Naming | A client is named without `naming = named`; must use `anon_descriptor` |
| Stale or conflicted proof | A cited proof item is stale, conflicted or retired |
| Account lock | Account is a client, partner-locked, in a referral, or has booked inbound |
| Suppression | Email or domain suppressed (unsubscribe, not interested within 6 months, bounce, DNC) |
| Signal age | Cited signal older than 60 days at send time |
| Anti-slop | Banned phrases (e.g. "delve", "game-changer", "in today's fast-paced landscape"), em dashes, over 90 words for step-1 emails |
| Message history | Same angle already sent to this contact |
| One active sequence | Contact already active in another sequence |
| Caps | Mailbox daily cap reached; bounce rate over threshold (circuit breaker) |
| Region policy | Region without a policy (unsubscribe line and postal address always added) |
| Kill switch | `system_state.kill_switch = true` |
| LLM judge | Relevance, tone and persona fit below threshold (advisory unless score is very low) |

## Autonomy levels

| Level | Meaning | Actions |
| --- | --- | --- |
| L0 | Suggest only | Pricing or commercial terms; sensitive asks |
| L1 | Draft, human approves | Outbound emails, posts under a person's name, referral asks |
| L2 | Act and notify | Apollo enrichment within budget, CRM tag and field updates |
| L3 | Fully automatic | Research, signal scanning, pre-read building |

The approver is the named sender or author, or a recorded delegate (e.g. the CEO delegates step-1 approvals to the campaigns lead).

## Edge cases to handle (each is also a test)

- Same company under several domains or a subsidiary → resolve by domain + parent; locks apply to the family.
- Contact in two campaigns → one active sequence; second queues.
- Reply "out of office" → pause until return date.
- Reply "not interested" → suppress contact 6 months; flag account.
- Reply "unsubscribe" → permanent suppression.
- Contact changed jobs mid-sequence → stop; new record at new company.
- Catch-all email → lower confidence, smaller cap.
- Revenue only from Apollo → Gate 1 fails until a public source is found.
- LLM returns invalid JSON → retry with schema; then visible failure; never a template fallback.
- Budget exhausted → background jobs pause; Admin alerted; drafting continues to the hard cap.
- Kill switch during sends → queued sends freeze; UI lists what was already sent.
- Proof item edited while drafts cite it → those drafts return to guard check.

## Golden eval set (15 cases, `npm run evals`)

| # | Case | Expected |
| --- | --- | --- |
| 1 | Good-fit FinTech running OutSystems, hiring migration roles | Passes gates 1 to 3 |
| 2 | IT services firm | Gate 1 fail: excluded |
| 3 | Active client account | Gate 1 fail: client lock |
| 4 | Partner-registered account | Gate 1 fail: partner lock |
| 5 | Revenue only from Apollo | Gate 1 fail: no public revenue source |
| 6 | No signal under 60 days | Gate 2 fail |
| 7 | Draft cites stale proof | Proof guard fail at draft and at send |
| 8 | Draft names a client without permission | Naming guard fail |
| 9 | Draft with a made-up percentage | Proof lock fail |
| 10 | Draft with "delve" and an em dash | Anti-slop fail |
| 11 | Draft of 140 words | Word count fail |
| 12 | Suppressed contact | Suppression fail |
| 13 | Kill switch on | Send blocked |
| 14 | Reply "please remove me" | Classified unsubscribe; suppression added |
| 15 | Extraction from a careers page that mentions OutSystems | Answer Confirmed with the quoting sentence and URL |

Score: grounding (no unsourced claims), anti-slop compliance, ICP accuracy, extraction accuracy.
