import 'server-only';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { listChatMails } from '@/lib/mail/inbox';
import { MAX_MAILS, emailChatAllowed, type InboxMail } from '@/lib/mail/inbox-query';
import { SourceUnavailableError, type AskCtx, type AskSource, type AskTool, type SourceItem } from './types';

/**
 * Gmail source (DECISIONS D43, D45). Read only, gmail.readonly scope. Only mail with the GMAIL_CHAT_LABEL label
 * (default gtm-test, synthetic test mail) is listed, matched by exact label name and label id in lib/mail/inbox.ts.
 * Available only to roles that can operate AND accounts allowed by emailChatAllowed (EMAIL_CHAT_ENABLED,
 * EMAIL_CHAT_USERS); everyone else gets Ask without email.
 */
export const mailAccess = (ctx: Pick<AskCtx, 'user' | 'env'>) => can.operate(ctx.user.roles) && emailChatAllowed(ctx.env, ctx.user.email);

const MAIL_ID = z.string().regex(/^[A-Za-z0-9]{1,64}$/);

/** One Gmail read per request: list_emails, get_email and summaries share it. */
const memo = new WeakMap<AskCtx, Promise<InboxMail[]>>();
function mails(ctx: AskCtx): Promise<InboxMail[]> {
  let p = memo.get(ctx);
  if (!p) {
    p = listChatMails().catch((e: unknown) => {
      throw new SourceUnavailableError(e instanceof Error ? e.message : String(e));
    });
    memo.set(ctx, p);
  }
  return p;
}

const item = (m: InboxMail, text: string): SourceItem => ({
  kind: 'email',
  id: m.id,
  label: `${m.subject || '(no subject)'} · ${m.from}`,
  data: { from: m.from, subject: m.subject, receivedAt: m.receivedAt, text },
});

const tools: AskTool[] = [
  {
    name: 'list_emails',
    description: 'Newest emails in the test mailbox (only the labelled synthetic test mail), with sender, subject, date and the start of the text.',
    input: z.object({ limit: z.number().int().min(1).max(MAX_MAILS).default(MAX_MAILS) }),
    run: async (ctx, i) => (await mails(ctx)).slice(0, i.limit as number).map((m) => item(m, m.text.slice(0, 300))),
  },
  {
    name: 'get_email',
    description: 'The full text of one email from list_emails.',
    input: z.object({ email_id: MAIL_ID.describe('Email id from list_emails.') }),
    run: async (ctx, i) => (await mails(ctx)).filter((m) => m.id === i.email_id).map((m) => item(m, m.text)),
  },
];

export const gmailSource: AskSource = {
  name: 'gmail',
  about: 'Email: the newest messages in the test mailbox that carry the synthetic test label (read only).',
  access: mailAccess,
  tools,
  unavailableNote: 'Email is unavailable right now; this answer uses app records only.',
  checkUpdates: async (ctx) =>
    (await mails(ctx)).map((m) => ({ id: m.id, title: m.subject || '(no subject)', subtitle: m.from, at: m.receivedAt, text: m.text })),
  summaryItems: async (ctx, ids) => (await mails(ctx)).filter((m) => ids.includes(m.id)).map((m) => item(m, m.text)),
};
