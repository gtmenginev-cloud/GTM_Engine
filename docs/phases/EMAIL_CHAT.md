# Email chat (plan)

A side panel opened from the top bar: shows recent test emails from the Gmail test sender mailbox, refreshes every 30 seconds
while the tab is visible, summarises newly seen mail and answers questions about the emails and the platform with Gemini.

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
- `components/mail/EmailChat.tsx`, `EmailChat.css` (new)
- `components/shell/Shell.tsx`, `components/shell/TopBar.tsx`, `.env.example`, `docs/DECISIONS.md`
- `tests/unit/inbox.test.ts` (new)
