# Phase 2: Gates, drafts, Inbox — plan

| Path | Why |
| --- | --- |
| `lib/gates/*` | 7 gates with reasons (built early, in Phase 1) |
| `lib/outbound/committee.ts` | Committee mapping: free Apollo people search by domain + persona titles → `people` with committee roles; email-only enrichment for champion and economic buyer after research passes |
| `lib/drafts/compose.ts`, `footer.ts` | 5-layer step-1 draft (persona, industry, live signal with URL, warm hook if any, one anonymized proof + Sprint Zero ask) with Gemini Flash; claims become `citations`; unsubscribe line and postal address always appended |
| `lib/guards/*` | Deterministic guards (proof lock, naming, stale proof, account lock, suppression, signal age, anti-slop, message history, one active sequence, caps, region policy, kill switch) then LLM judge (advisory unless very low). Pure core + DB context loader. Run at draft time, on every edit, and at send time |
| `lib/pipeline/approve.ts`, `execute.ts` | Approve / edit / reject with reason; send executor re-runs guards in the second before sending; only step with side effects |
| `lib/mail/*` | `MailProvider` interface; Gmail API and Microsoft Graph adapters (plain fetch); MOCK provider for local runs. Hackathon: every send goes to `TEST_RECIPIENT_MAILBOX` only |
| `lib/replies/*` | Reply fetch and classification (rules first: unsubscribe, bounce, out-of-office; then Gemini); DB trigger applies suppression and lifecycle |
| `app/(app)/inbox` | Inbox: cohort groups, draft, evidence panel, guard list, confidence, Approve / Edit / Reject, Nudge for items addressed to someone else |
| `supabase/migrations/*_proof_recheck.sql` | Proof item edits send citing drafts back to guard check |

---

# Phase 2 report

## What was built
- 7 gates with reasons (`lib/gates`), accounts-by-gate board, "Map committee and draft" action.
- Committee mapping from Apollo (free people search, email-only enrichment of champion and economic buyer).
- 5-layer step-1 drafts with citations and footer; approval addressed to the campaign owner.
- 12 deterministic guards plus an advisory LLM judge, run at draft, on every edit, and at send.
- Inbox: cohorts, draft, evidence, guards (draft and send), approve, edit (new version, re-check), reject with reason, nudge.
- `MailProvider`: Gmail API and Microsoft Graph adapters (plain fetch, per current docs), MOCK provider; hackathon redirect to the test mailbox; `npm run gmail:auth` for the refresh token.
- Replies: fetch job, rule-first classification, DB trigger for suppression, pauses and lifecycle; proof edits re-check citing drafts.

## How to verify
```bash
npm run test:unit
# .env.local: MAIL_PROVIDER=mock, TEST_RECIPIENT_MAILBOX=test-inbox@example.com
npm run dev &
npx tsx --conditions=react-server scripts/smoke/ui-phase2.ts     # 13 PASS lines
```
Real send: set `MAIL_PROVIDER=gmail`, `GOOGLE_OAUTH_CLIENT_ID/SECRET`, `GMAIL_REFRESH_TOKEN`, `TEST_SENDER_MAILBOX`, `TEST_RECIPIENT_MAILBOX`, then approve a draft; the `replies.fetch` job (worker) reads the reply.

## Mocked
- MOCK mail provider and fixture LLM in the smoke test. Postal address in the footer is a placeholder (`SENDER_POSTAL_ADDRESS`).
- No real email has been sent from this environment (no Gmail credentials here). The Graph adapter is written to the docs but not exercised.

## Known issues
- Gmail `threads.get` body parsing (`payload.parts[].body.data`) follows the API reference but has not run against a live mailbox.
- Graph reply matching is by subject and time (sendMail returns no id); fine for one test mailbox, not for scale.

## Acceptance
| Criterion | Result |
| --- | --- |
| A partner-locked or client account fails Gate 1 with the reason shown | PASS (Phase 1 browser smoke: "Partner-owned until 28 Feb 2027", "Active client") |
| A draft citing a stale proof item is blocked at draft and at send | PASS (Phase 2 browser smoke) |
| Editing a draft to add an unverified number makes the proof-lock guard fail | PASS (Phase 2 browser smoke) |
| Approve sends one email to the test mailbox; a reply is fetched and classified; "unsubscribe" adds a suppression | PASS with MOCK mail (send redirected to the test mailbox, reply classified, permanent suppression); NOT VERIFIED against a real Gmail mailbox |
