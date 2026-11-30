import 'server-only';
import { gmailAccessToken, gmailPlainText, type GmailPart } from './gmail';
import { MAX_CHARS_PER_MAIL, MAX_MAILS, chatQuery, type InboxMail } from './inbox-query';
import { stripQuoted } from './mime';

/**
 * Read-only Gmail inbox for the email chat. Gmail API reference: GET users/me/messages {q, maxResults} returns
 * ids only; GET users/me/messages/{id}?format=full returns headers and body. Scope gmail.readonly allows q.
 */
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

async function gmailGet<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  const j = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Gmail read failed: ${j.error?.message ?? res.status}`);
  return j;
}

export async function listChatMails(): Promise<InboxMail[]> {
  const params = new URLSearchParams({ q: chatQuery(process.env.GMAIL_CHAT_LABEL), maxResults: String(MAX_MAILS) });
  const token = await gmailAccessToken();
  const list = await gmailGet<{ messages?: { id: string }[] }>(`${API}/messages?${params}`, token);
  return Promise.all(
    (list.messages ?? []).map(async ({ id }) => {
      const msg = await gmailGet<{ internalDate?: string; payload?: GmailPart }>(`${API}/messages/${encodeURIComponent(id)}?format=full`, token);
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
}
