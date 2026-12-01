import 'server-only';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { getMailBodies, listMailMeta, type MailMeta } from '@/lib/mail/inbox';
import { MAX_MAILS, emailChatAllowed, scopeNotice, type InboxMail, type MailScope } from '@/lib/mail/inbox-query';
import { SourceUnavailableError, ToolInputError, type AskCtx, type AskSource, type AskTool, type SourceItem } from './types';

/**
 * Gmail source (DECISIONS D43, D45, D46). Read only, gmail.readonly scope. Label mode (default) lists only mail with
 * the GMAIL_CHAT_LABEL label (synthetic test mail); inbox mode lists the newest INBOX messages and is used only with
 * GEMINI_PAID=true (lib/mail/inbox-query.ts resolveMailScope). Available only to roles that can operate AND accounts
 * allowed by emailChatAllowed (EMAIL_CHAT_ENABLED, EMAIL_CHAT_USERS); everyone else gets Ask without email.
 */
export const mailAccess = (ctx: Pick<AskCtx, 'user' | 'env'>) => can.operate(ctx.user.roles) && emailChatAllowed(ctx.env, ctx.user.email);

const MAIL_ID = z.string().regex(/^[A-Za-z0-9]{1,64}$/);

/** Gmail failures become SourceUnavailableError: the message is logged on the server, never shown to the model. */
const unavailable = (e: unknown): never => {
  throw new SourceUnavailableError(e instanceof Error ? e.message : String(e));
};

const item = (m: MailMeta | InboxMail): SourceItem => ({
  kind: 'email',
  id: m.id,
  label: `${m.subject || '(no subject)'} · ${m.from}`,
  names: [m.subject],
  data: { from: m.from, subject: m.subject, receivedAt: m.receivedAt, ...('text' in m ? { text: m.text } : {}) },
});

type MailDeps = { listMailMeta: typeof listMailMeta; getMailBodies: typeof getMailBodies };

/** The Gmail source, with the mail functions injectable for unit tests. */
export function makeGmailSource(deps: MailDeps = { listMailMeta, getMailBodies }): AskSource {
  /** One header list per request: list_emails, get_email and summaries share it. */
  const memo = new WeakMap<AskCtx, Promise<{ scope: MailScope; mails: MailMeta[] }>>();
  const list = (ctx: AskCtx) => {
    let p = memo.get(ctx);
    if (!p) {
      p = deps.listMailMeta(ctx.env).catch(unavailable);
      memo.set(ctx, p);
    }
    return p;
  };
  const bodies = (ctx: AskCtx, ids: string[]) => deps.getMailBodies(ids, ctx.env).catch(unavailable);

  const tools: AskTool[] = [
    {
      name: 'list_emails',
      description: 'Newest emails Ask may read (the test label, or the inbox when inbox mode is on), any date, newest first: id, sender, subject and date. Use get_email with an item id for the text.',
      input: z.object({ limit: z.number().int().min(1).max(MAX_MAILS).default(MAX_MAILS) }),
      run: async (ctx, i) => (await list(ctx)).mails.slice(0, i.limit as number).map(item),
    },
    {
      name: 'get_email',
      description: 'The full text of one email. Pass the id field of an item from list_emails or get_updates.',
      input: z.object({ email_id: MAIL_ID.describe('The id field of an email item from list_emails or get_updates.') }),
      run: async (ctx, i) => {
        const id = i.email_id as string;
        const { mails } = await list(ctx);
        // An id that is not in the current list was guessed or is stale: say so instead of returning nothing (D48).
        if (!mails.some((m) => m.id === id)) throw new ToolInputError(`No email with id "${id}" in the list. Call list_emails and pass the id field of one of its items.`);
        const found = await bodies(ctx, [id]);
        if (!found.length) throw new ToolInputError(`Email "${id}" is no longer readable (its label may have been removed).`);
        return found.map(item);
      },
    },
  ];

  return {
    name: 'gmail',
    about: 'Email: the newest messages Ask may read (the synthetic test label, or the inbox in inbox mode), read only.',
    access: mailAccess,
    tools,
    unavailableNote: 'Email is unavailable right now; this answer uses app records only.',
    badge: ['new email', 'new emails'],
    // Headers only, newest first; ids already seen are not fetched again (lib/mail/inbox.ts). The cursor is not needed:
    // the browser compares ids with the ones already shown.
    checkUpdates: async (ctx) => {
      const { scope, mails } = await list(ctx);
      return {
        items: mails.map((m) => ({ id: m.id, kind: 'email', title: m.subject || '(no subject)', subtitle: m.from, at: m.receivedAt })),
        notice: scopeNotice(scope),
      };
    },
    summaryItems: async (ctx, ids) => (await bodies(ctx, ids)).map(item),
  };
}

export const gmailSource = makeGmailSource();
