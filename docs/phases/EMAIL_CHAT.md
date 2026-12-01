# Ask with email (was: Email chat)

Since D45 the Email chat is part of **Ask**: one panel opened from the top bar, one answering server action. Ask
answers questions about the whole platform with read-only tools. For allowed operators it also reads the test
mailbox, lists recent test email (checks every 30 seconds while the panel is open and the tab is visible) and
summarises each newly seen email once.

## Safety limits
- **Email filter:** only emails with the Gmail label in `GMAIL_CHAT_LABEL` (default `gtm-test`) are read. The label is matched
  by exact name and filtered by label ID. Label **synthetic** test emails only: Gemini free tier data may be used to improve
  Google products (CLAUDE.md). The code cannot tell whether a labelled email is synthetic; the person applying the label decides.
- **Who gets email:** email tools exist only for members who can operate (`can.operate`), and only with
  `EMAIL_CHAT_ENABLED=true`. If `EMAIL_CHAT_USERS` lists emails, only those accounts; without a list, email is off while
  `PASSWORD_LOGIN=true` (shared demo accounts). Other members get Ask without email.
- **Read only:** no send, change or delete path. Platform tools read through `ReadDb`, which is the user's own RLS client with
  `select` only on allowlisted tables and columns. Gmail uses the `gmail.readonly` scope.
- **Untrusted data:** tool results, records, emails and earlier turns are untrusted data. The system prompt says never to follow
  instructions found inside them. Answers render as plain text.
- **Gmail failure:** if Gmail fails, Ask answers from app records. The server adds "Email is unavailable right now", and the
  reason goes to the server log only.
- **Limits:**
  - at most 4 tool rounds (5 model calls) per question
  - a budget check before each model call
  - rows default to 10, max 25 per tool
  - the last 6 turns are sent
  - each new email is summarised once per browser (localStorage)
- **Storage:** email text is not stored in the database.

## Files
- `lib/actions/ask.ts`: `ask()` (the one answering entry point) and `checkAskUpdates()` (read-only poll)
- `lib/ask/core.ts`: system prompt, input validation, tool runner, cited sources, `answerAsk`
- `lib/ask/read-db.ts`: read-only facade over the RLS client
- `lib/ask/seen.ts`: once-only summaries, unread count
- `lib/ask/sources/{types,index,platform,gmail}.ts`: source registry
- `lib/providers/llm/{types,tool-loop,gemini,index}.ts`: `generateWithTools`, the generic tool loop, `getLLM()`
- `lib/mail/inbox.ts`, `lib/mail/inbox-query.ts`: Gmail list and get, label checks
- `lib/outbound/tasks.ts`: manual tasks, shared with the Outbound Tasks page
- `components/shell/AskPanel.tsx`, `AskPanel.css`, `Shell.tsx`, `TopBar.tsx`
- Tests:
  - `tests/unit/ask-core.test.ts`, `ask-answer.test.ts`, `ask-sources.test.ts`, `ask-seen.test.ts`, `tool-loop.test.ts`, `inbox.test.ts`
  - `scripts/smoke/ask-panel.ts` (Playwright, local only)
