import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type JobKind = 'research.account' | 'draft.account' | 'send.touch' | 'replies.fetch' | 'lifecycle.recompute' | 'guards.recheck' | 'n8n.feedback';

/** Enqueue with an idempotency key: the same key never creates a second job. */
export async function enqueue(db: SupabaseClient, kind: JobKind, payload: Record<string, unknown>, idempotencyKey: string, opts: { runAfter?: Date; createdBy?: string | null } = {}) {
  const { data, error } = await db
    .from('jobs')
    .upsert({ kind, payload, idempotency_key: idempotencyKey, run_after: (opts.runAfter ?? new Date()).toISOString(), created_by: opts.createdBy ?? null }, { onConflict: 'idempotency_key', ignoreDuplicates: true })
    .select('id');
  if (error) throw new Error(`enqueue failed: ${error.message}`);
  return { id: data?.[0]?.id as string | undefined, duplicate: !data?.length };
}
