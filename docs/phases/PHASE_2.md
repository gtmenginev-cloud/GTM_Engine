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
