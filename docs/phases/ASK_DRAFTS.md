# Ask drafts into the approval Inbox (checkpoint D, built)

Ask can propose an email draft. It never sends. A person clicks "Send to Inbox for approval" on the draft card. Only
that click creates the draft, using the same pipeline as the MCP `create_draft` tool (`storeExternalDraft`):
- a new artifact and version
- citations
- guards at draft time
- a pending approval for the campaign owner
- a `draft.created` event

The existing approval and send path is unchanged:
- approve re-runs the guards
- the send executor runs the guards again
- every send goes to `TEST_RECIPIENT_MAILBOX` (D35)

## Rules
- **Recipient:**
  - The recipient must be a CRM person (`people`, with an email and an account).
  - Or it is the sender of an email Ask lists, but only when that From address exactly matches a CRM person's email (decided with the owner).
  - The model can only pass `person_id` or `reply_to_email_id`. There is no field for a free-form address, so an address taken from email text alone can never become a recipient.
- **Proposal:** the `propose_email_draft` tool validates the recipient and campaign through the user's RLS client and writes the subject and body with the drafting model. It stores nothing. It is offered only to roles that can operate (the same rule as MCP `create_draft`).
- **Click:** `createAskDraft` re-checks everything on the server and never trusts the card:
  - the role
  - the recipient, and that the email being replied to is still listed with a matching sender
  - the campaign
  - the lengths of subject and body
  - the per-user daily cap (`ASK_DRAFTS_PER_DAY`, default 10, counted from `ask.draft.created` events since 00:00 UTC)

  It then calls `storeExternalDraft` and records an `ask.draft.created` event.
- **Ask itself still cannot send, approve, reject or edit.** `ask()` returns proposals only. Tests check that `lib/ask` and the Ask actions do not import the send, approve or edit code, and that tools read only.
- **Drafting model fallback:** a 503 is retried once after 1.5 seconds. If the drafting model is still unavailable, the call falls back once to the extract model and the fallback is logged (D50).
- **Duplicates:** a pending Ask draft for the same person from the last 10 minutes is refused, so a reopened card cannot create a second one.

## Verify (local)
```
npx tsx scripts/dev/seed-test-sender-contact.ts   # once: synthetic CRM contact for the test sender (local Supabase only)
npm run test:unit
DEV_LOG=<dev server log> npx tsx scripts/smoke/ask-panel.ts
```
The smoke check "golden 6" asks "Draft a reply to the legacy app migration email", checks the card, clicks the button, and checks in
the local database:
- exactly one new pending approval and one `ask.draft.created` event
- draft-time guard results exist for the new draft
- no new touch and no `send.sent` event

Re-running it within 10 minutes is refused as a duplicate while the previous Ask draft is still pending.

## Files
- `lib/ask/drafts.ts` (new): proposal and recipient checks, daily cap, `createDraftFromProposal` with injected dependencies
- `lib/ask/sources/drafts.ts` (new): the `propose_email_draft` tool (operators), registered in `lib/ask/sources/index.ts`
- `lib/ask/core.ts`: proposals returned with the answer
- `lib/actions/ask-drafts.ts` (new): `createAskDraft` server action
- `lib/drafts/store.ts`: optional cohort label (default unchanged)
- `lib/providers/llm/gemini.ts`: one retry on 503, then the drafting model fallback (D50)
- `components/shell/AskPanel.tsx`, `AskPanel.css`: draft card with campaign choice and the button
- `scripts/dev/seed-test-sender-contact.ts` (new, local only): synthetic CRM contact for the test sender, with the address read from `TEST_SENDER_MAILBOX` at run time
- Tests:
  - `tests/unit/ask-drafts.test.ts`, `tests/unit/ask-readonly.test.ts`
  - golden check in `scripts/smoke/ask-panel.ts`
- `docs/DECISIONS.md` (D49, D50, D51), `.env.example` (`ASK_DRAFTS_PER_DAY`)
