import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { enqueue } from '@/lib/jobs/queue';
import { n8nClient, type N8nClient } from './client';
import type { FeedbackDecision } from './contract';

/**
 * Feedback to n8n (PHASE_N8N_BRIDGE.md section 7). When an n8n artifact is approved (also through "approve similar"),
 * rejected, sent, replied to or bounced, a `jobs` row `n8n.feedback` is queued (idempotency key artifact id +
 * decision); the worker POSTs `{ sequenceKey, decision, reason, at }` to /gtm/feedback with the existing retry rules.
 * Queuing never throws: approval and sending never wait on, or fail because of, n8n.
 */

/** The n8n sequenceKey (Apollo person id) from an artifact's external_ref '<sequenceKey>:<n>' or '<sequenceKey>:li<n>'. */
export function sequenceKeyFromRef(ref: string | null | undefined): string | null {
  if (!ref) return null;
  const m = /^(.+):(?:\d+|li\d+)$/.exec(ref);
  return m ? m[1] : null;
}

export type FeedbackPayload = { artifactId: string; decision: FeedbackDecision; reason?: string; at: string };

export async function enqueueN8nFeedback(db: SupabaseClient, artifactId: string, decision: FeedbackDecision, reason?: string | null): Promise<{ queued: boolean }> {
  try {
    const { data: art } = await db.from('artifacts').select('external_ref').eq('id', artifactId).maybeSingle();
    if (!sequenceKeyFromRef(art?.external_ref)) return { queued: false }; // not an n8n artifact
    const payload: FeedbackPayload = { artifactId, decision, ...(reason ? { reason: reason.slice(0, 1000) } : {}), at: new Date().toISOString() };
    const r = await enqueue(db, 'n8n.feedback', payload, `n8n:feedback:${artifactId}:${decision}`);
    return { queued: !r.duplicate };
  } catch (e) {
    console.error(`[n8n.feedback] could not queue ${decision} for artifact ${artifactId}: ${(e as Error).name}`);
    return { queued: false };
  }
}

/** Worker handler for `n8n.feedback`. Throws on failure so the worker retries (backoff, max attempts). */
export async function sendN8nFeedback(db: SupabaseClient, payload: Record<string, unknown>, client: N8nClient = n8nClient()) {
  const p = payload as Partial<FeedbackPayload>;
  if (!p.artifactId || !p.decision || !p.at) throw new Error('n8n.feedback payload is incomplete');
  const { data: art } = await db.from('artifacts').select('external_ref').eq('id', p.artifactId).maybeSingle();
  const sequenceKey = sequenceKeyFromRef(art?.external_ref);
  if (!sequenceKey) throw new Error(`artifact ${p.artifactId} has no n8n sequence key`);
  const res = await client.feedback({ sequenceKey, decision: p.decision, ...(p.reason ? { reason: p.reason } : {}), at: p.at });
  // Owner, 9 Dec: matched 0 is a success, but worth a log line (ids only).
  if (res.matched === 0) console.warn(`[n8n.feedback] n8n matched no sequence for artifact ${p.artifactId} (${p.decision})`);
  return { matched: res.matched };
}
