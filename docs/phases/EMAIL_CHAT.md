# Email chat (plan)

A small page at `/mail`: shows recent test emails from the Gmail test sender mailbox, refreshes every 30 seconds
while the tab is visible, and answers questions about them with Gemini.

## Safety limits
- Only emails with the Gmail label in `GMAIL_CHAT_LABEL` (default `gtm-test`) are read. Label **synthetic** test
  emails only: Gemini free tier data may be used to improve Google products (CLAUDE.md). The code cannot tell
  whether a labelled email is synthetic; the person applying the label decides.
- Read only: the page has no send, change or delete path. The model gets no tools.
- Members who can operate only (`can.operate`). Gemini calls pass the budget check.
- Email text is not stored in the database.

## Files
- `lib/mail/inbox-query.ts` (new): label check, message parsing, prompt building (pure, unit tested)
- `lib/mail/inbox.ts` (new): Gmail `users.messages.list` + `users.messages.get`
- `lib/mail/gmail.ts`: export the token and text helpers
- `lib/actions/email-chat.ts` (new): server actions
- `app/(app)/mail/page.tsx`, `components/mail/EmailChat.tsx`, `EmailChat.css` (new)
- `components/shell/Sidebar.tsx`, `lib/routes.ts`, `.env.example`, `docs/DECISIONS.md`
- `tests/unit/inbox.test.ts` (new)
