import 'server-only';
import { gmailAccessToken, gmailPlainText, type GmailPart } from './gmail';
import { MAX_CHARS_PER_MAIL, findLabelId, listParams, resolveMailScope, type InboxMail, type MailScope } from './inbox-query';
import { stripQuoted } from './mime';
import { geminiPaid } from '@/lib/integrations/n8n/fence';
import { mailRefs, realMessageIds, refersToRealMail } from '@/lib/integrations/n8n/fence-mail';

/**
 * Read-only Gmail for Ask (DECISIONS D43, D45, D46). Gmail API reference (read 1 Dec 2026):
 * - GET users/me/labels → labels[{id, name}]
 * - GET users/me/messages {labelIds (all must match), maxResults (max 500), includeSpamTrash} → ids only
 * - GET users/me/messages/{id}?format=metadata&metadataHeaders=… → labelIds, internalDate and the named headers only
 * - GET users/me/messages/{id}?format=full → body parsed in `payload`
 * All accept the gmail.readonly scope.
 *
 * Label mode matches the label by exact name and filters by label id (a `q` search would also match look-alike
 * labels). Inbox mode (only with GEMINI_PAID=true) lists INBOX without spam and trash. Each message's labels are
 * checked again. The 30 s poll fetches headers only, and only for ids it has not seen; bodies are fetched only for a
 * question or a summary. Mail text is never logged or stored.
 * Real-data fence (D65): unless GEMINI_PAID=true, mail that refers to an email sent for a real (n8n) draft is left out
 * (its Message-ID, In-Reply-To or References header names one of those touches), so it never reaches a model.
 */
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type MailMeta = Omit<InboxMail, 'text'>;
type GmailMessage = { id?: string; labelIds?: string[]; internalDate?: string; payload?: GmailPart };

async function gmailGet<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Gmail read failed: ${j.error?.message ?? res.status}`);
  return j;
}

/** Label name → id, for 10 minutes. A missing label is not cached, so creating it takes effect at once. */
const LABEL_TTL_MS = 10 * 60_000;
const labelIds = new Map<string, { id: string; at: number }>();
async function labelIdFor(name: string, token: string): Promise<string> {
  const hit = labelIds.get(name);
  if (hit && Date.now() - hit.at < LABEL_TTL_MS) return hit.id;
  const { labels } = await gmailGet<{ labels?: { id: string; name: string }[] }>(`${API}/labels`, token);
  const id = findLabelId(labels ?? [], name);
  if (!id) throw new Error(`The Gmail label "${name}" does not exist in the test mailbox. Create it and apply it to a synthetic test email.`);
  labelIds.set(name, { id, at: Date.now() });
  return id;
}

/** Headers of messages already seen (they do not change), keyed by filter label and id; oldest dropped past 500. */
const META_MAX = 500;
const metaCache = new Map<string, MailMeta & { refs: string[] }>();
function remember(key: string, m: MailMeta & { refs: string[] }) {
  metaCache.set(key, m);
  if (metaCache.size > META_MAX) metaCache.delete(metaCache.keys().next().value!);
}

const header = (msg: GmailMessage, n: string) => msg.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
const toMeta = (id: string, msg: GmailMessage): MailMeta => ({ id, from: header(msg, 'from'), subject: header(msg, 'subject'), receivedAt: new Date(Number(msg.internalDate ?? 0)).toISOString() });

/** The newest messages in the current scope, headers only. */
export async function listMailMeta(env: Record<string, string | undefined> = process.env): Promise<{ scope: MailScope; mails: MailMeta[] }> {
  const scope = resolveMailScope(env);
  const token = await gmailAccessToken();
  const filter = scope.scope === 'inbox' ? 'INBOX' : await labelIdFor(scope.label, token);
  const fenced = geminiPaid(env) ? null : await realMessageIds();
  const list = await gmailGet<{ messages?: { id: string }[] }>(`${API}/messages?${listParams(scope.scope, filter)}`, token);
  const mails = await Promise.all(
    (list.messages ?? []).map(async ({ id }) => {
      const key = `${filter}:${id}`;
      const cached = metaCache.get(key);
      if (cached) return cached;
      const q = new URLSearchParams([['format', 'metadata'], ...['From', 'Subject', 'Message-ID', 'In-Reply-To', 'References'].map((h) => ['metadataHeaders', h])]);
      const msg = await gmailGet<GmailMessage>(`${API}/messages/${encodeURIComponent(id)}?${q}`, token);
      if (!msg.labelIds?.includes(filter)) return null; // label removed between list and get, or an API surprise
      const m = { ...toMeta(id, msg), refs: mailRefs({ messageId: header(msg, 'message-id'), inReplyTo: header(msg, 'in-reply-to'), references: header(msg, 'references') }) };
      remember(key, m);
      return m;
    }),
  );
  // The refs are for the fence only: they are dropped before the list leaves this module.
  return { scope, mails: mails.filter((m) => m !== null && !(fenced && refersToRealMail(m.refs, fenced))).map((m) => ({ id: m!.id, from: m!.from, subject: m!.subject, receivedAt: m!.receivedAt })) };
}

/** Full text for ids that are in the current list only: ids can narrow the list, never reach other mail. */
export async function getMailBodies(ids: string[], env: Record<string, string | undefined> = process.env): Promise<InboxMail[]> {
  const { scope, mails } = await listMailMeta(env);
  const wanted = mails.filter((m) => ids.includes(m.id));
  if (!wanted.length) return [];
  const token = await gmailAccessToken();
  const filter = scope.scope === 'inbox' ? 'INBOX' : await labelIdFor(scope.label, token);
  const out = await Promise.all(
    wanted.map(async (m) => {
      const msg = await gmailGet<GmailMessage>(`${API}/messages/${encodeURIComponent(m.id)}?format=full`, token);
      if (!msg.labelIds?.includes(filter)) return null;
      return { ...toMeta(m.id, msg), text: stripQuoted(gmailPlainText(msg.payload)).slice(0, MAX_CHARS_PER_MAIL) };
    }),
  );
  return out.filter((m): m is InboxMail => m !== null);
}
