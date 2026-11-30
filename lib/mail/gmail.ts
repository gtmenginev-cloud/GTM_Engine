import 'server-only';
import { base64url, buildMime, fromBase64url, stripQuoted } from './mime';
import type { IncomingMail, MailProvider, OutgoingMail, SentMail } from './types';

/**
 * Gmail API adapter (indexnine.com, Google Workspace). Plain fetch; endpoints from the Gmail API reference:
 * POST users/me/messages/send {raw, threadId}; GET users/me/threads/{id}?format=full.
 * Auth: OAuth refresh token for the test sender mailbox (scopes gmail.send + gmail.readonly), see scripts/gmail-auth.ts.
 */
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
let cached: { token: string; exp: number } | null = null;

export async function gmailAccessToken() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const { GOOGLE_OAUTH_CLIENT_ID: id, GOOGLE_OAUTH_CLIENT_SECRET: secret, GMAIL_REFRESH_TOKEN: refresh } = process.env;
  if (!id || !secret || !refresh) throw new Error('Gmail is not configured: set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET and GMAIL_REFRESH_TOKEN (npm run gmail:auth).');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: refresh, grant_type: 'refresh_token' }),
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Gmail token refresh failed: ${j.error_description ?? j.error ?? res.status}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

export type GmailPart = { mimeType?: string; body?: { data?: string }; parts?: GmailPart[]; headers?: { name: string; value: string }[] };
export function gmailPlainText(p: GmailPart | undefined): string {
  if (!p) return '';
  if (p.mimeType === 'text/plain' && p.body?.data) return fromBase64url(p.body.data);
  for (const c of p.parts ?? []) {
    const t = gmailPlainText(c);
    if (t) return t;
  }
  return p.body?.data ? fromBase64url(p.body.data).replace(/<[^>]+>/g, ' ') : '';
}

export class GmailProvider implements MailProvider {
  readonly name = 'gmail' as const;

  async send(m: OutgoingMail): Promise<SentMail> {
    const token = await gmailAccessToken();
    const res = await fetch(`${API}/messages/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: base64url(buildMime(m)), ...(m.threadId ? { threadId: m.threadId } : {}) }),
    });
    const j = (await res.json()) as { id?: string; threadId?: string; error?: { message?: string } };
    if (!res.ok || !j.id) throw new Error(`Gmail send failed: ${j.error?.message ?? res.status}`);
    return { providerMessageId: j.id, threadId: j.threadId ?? null };
  }

  async fetchReplies(sent: { threadId: string | null; ourAddress: string }): Promise<IncomingMail[]> {
    if (!sent.threadId) return [];
    const token = await gmailAccessToken();
    const res = await fetch(`${API}/threads/${sent.threadId}?format=full`, { headers: { Authorization: `Bearer ${token}` } });
    const j = (await res.json()) as { messages?: { id: string; internalDate?: string; payload?: GmailPart }[]; error?: { message?: string } };
    if (!res.ok) throw new Error(`Gmail thread fetch failed: ${j.error?.message ?? res.status}`);
    return (j.messages ?? [])
      .map((msg) => {
        const h = (n: string) => msg.payload?.headers?.find((x) => x.name.toLowerCase() === n)?.value ?? '';
        return { providerMessageId: msg.id, from: h('from'), subject: h('subject'), receivedAt: new Date(Number(msg.internalDate ?? Date.now())).toISOString(), text: stripQuoted(gmailPlainText(msg.payload)) };
      })
      .filter((x) => !x.from.toLowerCase().includes(sent.ourAddress.toLowerCase()));
  }
}
