import 'server-only';
import { stripQuoted } from './mime';
import type { IncomingMail, MailProvider, OutgoingMail, SentMail } from './types';

/**
 * Microsoft Graph adapter (indexnine.tech, indexninetech.com on Microsoft 365). Client-credentials token;
 * POST /users/{sender}/sendMail returns 202 with no body, so we store our own x-gtm-message-id and match replies
 * by subject and time in the sender's inbox. Not exercised in the hackathon (Gmail test mailbox is used, D4).
 */
let cached: { token: string; exp: number } | null = null;
async function token() {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const { MS_GRAPH_TENANT_ID: t, MS_GRAPH_CLIENT_ID: id, MS_GRAPH_CLIENT_SECRET: s } = process.env;
  if (!t || !id || !s) throw new Error('Microsoft Graph is not configured: set MS_GRAPH_TENANT_ID, MS_GRAPH_CLIENT_ID, MS_GRAPH_CLIENT_SECRET.');
  const res = await fetch(`https://login.microsoftonline.com/${t}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: s, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }),
  });
  const j = (await res.json()) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!res.ok || !j.access_token) throw new Error(`Graph token failed: ${j.error_description ?? res.status}`);
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return cached.token;
}

export class GraphProvider implements MailProvider {
  readonly name = 'graph' as const;

  async send(m: OutgoingMail): Promise<SentMail> {
    const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(m.from)}/sendMail`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: m.subject,
          body: { contentType: 'Text', content: m.text },
          toRecipients: [{ emailAddress: { address: m.to } }],
          internetMessageHeaders: [{ name: 'x-gtm-message-id', value: m.messageId }],
        },
        saveToSentItems: true,
      }),
    });
    if (res.status !== 202) throw new Error(`Graph sendMail failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return { providerMessageId: m.messageId, threadId: null };
  }

  async fetchReplies(sent: { subject: string; sentAt: string; ourAddress: string }): Promise<IncomingMail[]> {
    const url = new URL(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sent.ourAddress)}/messages`);
    url.searchParams.set('$filter', `receivedDateTime ge ${new Date(sent.sentAt).toISOString()}`);
    url.searchParams.set('$select', 'id,subject,from,receivedDateTime,body');
    url.searchParams.set('$top', '50');
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await token()}`, Prefer: 'outlook.body-content-type="text"' } });
    const j = (await res.json()) as { value?: { id: string; subject: string; from?: { emailAddress?: { address?: string } }; receivedDateTime: string; body?: { content?: string } }[] };
    if (!res.ok) throw new Error(`Graph list messages failed: ${res.status}`);
    const base = sent.subject.replace(/^(re|fw|fwd):\s*/i, '').toLowerCase();
    return (j.value ?? [])
      .filter((x) => x.subject.toLowerCase().includes(base) && x.from?.emailAddress?.address?.toLowerCase() !== sent.ourAddress.toLowerCase())
      .map((x) => ({ providerMessageId: x.id, from: x.from?.emailAddress?.address ?? '', subject: x.subject, receivedAt: x.receivedDateTime, text: stripQuoted(x.body?.content ?? '') }));
  }
}
