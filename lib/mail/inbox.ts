import 'server-only';
import { gmailAccessToken, gmailPlainText, type GmailPart } from './gmail';
import { MAX_CHARS_PER_MAIL, MAX_MAILS, chatLabelName, findLabelId, type InboxMail } from './inbox-query';
import { stripQuoted } from './mime';

/**
 * Read-only Gmail inbox for the email chat (DECISIONS D43). Gmail API reference (read 30 Nov 2026):
 * GET users/me/labels → labels[{id, name, type}]; GET users/me/messages {labelIds (all must match), maxResults,
 * includeSpamTrash} → ids only; GET users/me/messages/{id}?format=full → labelIds, headers and body.
 * All three accept the gmail.readonly scope.
 *
 * The label is matched by its exact name and filtered by label ID, not by a `q` search: Gmail search would also
 * match other labels whose names only look alike (for example "gtm test"). Each message's labels are checked again.
 */
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

async function gmailGet<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Gmail read failed: ${j.error?.message ?? res.status}`);
  return j;
}

export async function listChatMails(): Promise<InboxMail[]> {
  const name = chatLabelName(process.env.GMAIL_CHAT_LABEL);
  const token = await gmailAccessToken();
  const { labels } = await gmailGet<{ labels?: { id: string; name: string }[] }>(`${API}/labels`, token);
  const labelId = findLabelId(labels ?? [], name);
  if (!labelId) throw new Error(`The Gmail label "${name}" does not exist in the test mailbox. Create it and apply it to a synthetic test email.`);

  const params = new URLSearchParams({ labelIds: labelId, maxResults: String(MAX_MAILS), includeSpamTrash: 'false' });
  const list = await gmailGet<{ messages?: { id: string }[] }>(`${API}/messages?${params}`, token);
  const mails = await Promise.all(
    (list.messages ?? []).map(async ({ id }) => {
      const msg = await gmailGet<{ labelIds?: string[]; internalDate?: string; payload?: GmailPart }>(`${API}/messages/${encodeURIComponent(id)}?format=full`, token);
      if (!msg.labelIds?.includes(labelId)) return null; // label removed between list and get, or an API surprise
      const header = (n: string) => msg.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
      return {
        id,
        from: header('from'),
        subject: header('subject'),
        receivedAt: new Date(Number(msg.internalDate ?? 0)).toISOString(),
        text: stripQuoted(gmailPlainText(msg.payload)).slice(0, MAX_CHARS_PER_MAIL),
      };
    }),
  );
  return mails.filter((m): m is InboxMail => m !== null);
}
