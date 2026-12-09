import 'server-only';
import { createAdminClient } from '@/lib/db/admin';
import { FENCE_FIELD } from './fence';

/**
 * Real-data fence for Ask's Gmail source (D65). Emails sent for n8n drafts are redirected to the test mailbox (D35) but
 * still carry a real prospect's name and company, and replies to them quote that text. Ask may send mail text to
 * Gemini, so a message whose Message-ID, In-Reply-To or References header names one of our touches for a real (n8n)
 * artifact is left out of every Ask mail list unless GEMINI_PAID=true. The ids are read with the service role
 * (touches of real artifacts are hidden from Ask's own read layer) and cached for 30 seconds. Fails closed: if the
 * lookup fails, the caller gets an error and Gmail is reported unavailable.
 */
const TTL_MS = 30_000;
let cache: { at: number; ids: Set<string> } | null = null;

export const normMessageId = (s: string) => s.trim().replace(/^<|>$/g, '').toLowerCase();

/** Message ids a mail refers to: its own Message-ID plus In-Reply-To and References. */
export function mailRefs(h: { messageId?: string; inReplyTo?: string; references?: string }): string[] {
  const ids = [h.messageId, h.inReplyTo, h.references].flatMap((v) => (v ?? '').match(/<[^<>\s]+>/g) ?? []);
  return [...new Set(ids.map(normMessageId))];
}

export const refersToRealMail = (refs: readonly string[], real: ReadonlySet<string>) => refs.some((r) => real.has(r));

/** RFC Message-IDs of touches for real (n8n) artifacts, normalised. */
export async function realMessageIds(): Promise<Set<string>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.ids;
  const { data, error } = await createAdminClient().from('touches').select('rfc_message_id').eq(FENCE_FIELD, true).not('rfc_message_id', 'is', null).limit(10_000);
  if (error) throw new Error('Gmail is unavailable: the real-data fence could not be checked.');
  const ids = new Set((data ?? []).map((t) => normMessageId(String(t.rfc_message_id))));
  cache = { at: Date.now(), ids };
  return ids;
}
