# Ask with email (was: Email chat)

Since D45 the Email chat is part of **Ask**: one panel opened from the top bar, one answering server action. Ask
answers questions about the whole platform with read-only tools. For allowed operators it also reads email.

Since D47 the app checks for updates every 30 seconds while the tab is visible, whether the panel is open or not:
- Email: the newest messages (headers only).
- Platform: new replies, pending Inbox approvals, failed jobs (operators only) and signals.

The Ask button shows how many items have not been shown yet. Opening the panel makes one summary call for the new
items. Polling never calls the model.

## Safety limits
- **Email filter:** by default only emails with the Gmail label in `GMAIL_CHAT_LABEL` (default `gtm-test`) are read. The label is
  matched by exact name and filtered by label ID. Label **synthetic** test emails only: Gemini free tier data may be used to
  improve Google products (CLAUDE.md). The code cannot tell whether a labelled email is synthetic; the person applying the
  label decides.
- **Inbox mode (D46):** `GMAIL_CHAT_SCOPE=inbox` reads the newest INBOX messages (no spam or trash), and only when
  `GEMINI_PAID=true` declares a billing-enabled Gemini project. Otherwise Ask stays on the label and the panel says why.
  The code cannot verify billing.
- **Who gets email:** email tools exist only for members who can operate (`can.operate`), and only with
  `EMAIL_CHAT_ENABLED=true`. If `EMAIL_CHAT_USERS` lists emails, only those accounts; without a list, email is off while
  `PASSWORD_LOGIN=true` (shared demo accounts). Other members get Ask without email.
- **Read only:** Ask itself has no send, approve, change or delete path. The one exception is a person's click on a draft card, which adds a draft to the Inbox for approval (D51). Platform tools read through `ReadDb`, which is the user's own RLS client with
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
  - each new email or platform update is summarised once per browser (localStorage)
  - at most 20 platform updates (5 per kind) and 10 emails per poll
  - the poll fetches email headers only, and bodies only for questions and summaries
- **Storage:** email text is not stored in the database.

## Files
- `lib/actions/ask.ts`: `ask()` (the one answering entry point) and `checkAskUpdates()` (read-only poll)
- `lib/ask/core.ts`: system prompt, input validation, tool runner, cited sources, `answerAsk`
- `lib/ask/read-db.ts`: read-only facade over the RLS client
- `lib/ask/seen.ts`: once-only summaries, per-source shown ids and cursors, badge count and label
- `lib/ask/sources/{types,index,platform,gmail}.ts`: source registry
- `lib/providers/llm/{types,tool-loop,gemini,index}.ts`: `generateWithTools`, the generic tool loop, `getLLM()`
- `lib/mail/inbox.ts`, `lib/mail/inbox-query.ts`: Gmail list and get, label checks
- `lib/outbound/tasks.ts`: manual tasks, shared with the Outbound Tasks page
- `lib/home/campaign.ts`: Home task queue and CRM data health, shared with the Campaign Home (D48)
- `lib/demo/static-engines.ts`: MOCK sample numbers of the static engines, shared by the screens and `static_engines` (D48)
- `lib/ask/drafts.ts`, `lib/ask/sources/drafts.ts`, `lib/actions/ask-drafts.ts`: draft proposals and the click into the Inbox (D51, see `ASK_DRAFTS.md`)
- `components/shell/AskPanel.tsx`, `AskPanel.css`, `Shell.tsx`, `TopBar.tsx`
- Tests:
  - `tests/unit/ask-core.test.ts`, `ask-answer.test.ts`, `ask-sources.test.ts`, `ask-seen.test.ts`, `ask-updates.test.ts`, `ask-fixes.test.ts`, `ask-drafts.test.ts`, `ask-readonly.test.ts`, `tool-loop.test.ts`, `inbox.test.ts`
  - `scripts/smoke/ask-panel.ts` (Playwright, local only; golden checks for the D48 bugs; `DEV_LOG=<dev server log>` also checks the tool trace)
