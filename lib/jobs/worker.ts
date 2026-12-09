import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BudgetExceededError, JobsPausedError, KillSwitchError } from '@/lib/budget/check';
import { MissingKeyError } from '@/lib/providers/meter';
import { runAccountResearch } from '@/lib/research/runner';
import { executeTouch, fetchReplies } from '@/lib/pipeline/execute';
import { prepareAccount } from '@/lib/outbound/prepare';
import { runGuards } from '@/lib/guards/run';
import { sendN8nFeedback } from '@/lib/integrations/n8n/feedback';

type Job = { id: string; kind: string; payload: Record<string, unknown>; attempts: number; max_attempts: number };
type Handler = (db: SupabaseClient, job: Job) => Promise<unknown>;

const handlers: Record<string, Handler> = {
  'research.account': (db, j) => runAccountResearch(db, { campaignId: String(j.payload.campaignId), accountId: String(j.payload.accountId), maxStage: (j.payload.maxStage as 1 | 2) ?? 2, jobId: j.id }),
  'lifecycle.recompute': async (db) => (await db.rpc('recompute_lifecycles_job')).data,
  'send.touch': (db, j) => executeTouch(db, String(j.payload.touchId)),
  'replies.fetch': (db) => fetchReplies(db),
  'draft.account': (db, j) => prepareAccount(db, { campaignId: String(j.payload.campaignId), accountId: String(j.payload.accountId), userId: (j.payload.userId as string) ?? null }),
  // Proof item edited while drafts cite it: those drafts return to guard check (GUARDRAILS edge case).
  'guards.recheck': async (db, j) => {
    const ids = (j.payload.artifactIds as string[]) ?? [];
    for (const id of ids) {
      const { data: a } = await db.from('artifacts').select('current_version').eq('id', id).single();
      const { data: v } = a ? await db.from('artifact_versions').select('id').eq('artifact_id', id).eq('version', a.current_version).single() : { data: null };
      if (v) await runGuards(db, id, v.id, 'draft', { judge: false });
    }
    return { rechecked: ids.length };
  },
  // Feedback to n8n (PHASE_N8N_BRIDGE.md section 7): retried with the rules below; never blocks approval or sending.
  'n8n.feedback': (db, j) => sendN8nFeedback(db, j.payload),
};

export function registerHandler(kind: string, h: Handler) {
  handlers[kind] = h;
}

/** Drains ready jobs until the deadline. Retries with exponential backoff; budget and kill-switch stops pause instead of failing. */
export async function drainJobs(db: SupabaseClient, opts: { deadlineMs: number; batch?: number }) {
  const started = Date.now();
  const summary = { done: 0, failed: 0, retried: 0, paused: 0 };
  while (Date.now() - started < opts.deadlineMs) {
    const { data: jobs, error } = await db.rpc('claim_jobs', { p_limit: opts.batch ?? 3, p_max_runtime_seconds: Math.ceil(opts.deadlineMs / 1000) + 30 });
    if (error) throw new Error(`claim_jobs failed: ${error.message}`);
    if (!jobs?.length) break;
    await Promise.all(
      (jobs as Job[]).map(async (job) => {
        const h = handlers[job.kind];
        try {
          if (!h) throw new Error(`No handler for job kind ${job.kind}`);
          const result = await h(db, job);
          await db.from('jobs').update({ status: 'done', result: result ?? null, last_error: null, locked_at: null }).eq('id', job.id);
          summary.done++;
        } catch (e) {
          const msg = (e as Error).message;
          if (e instanceof BudgetExceededError || e instanceof KillSwitchError || e instanceof JobsPausedError) {
            await db.from('jobs').update({ status: 'paused', last_error: msg, attempts: job.attempts - 1, locked_at: null }).eq('id', job.id);
            summary.paused++;
          } else if (job.attempts < job.max_attempts && !(e instanceof MissingKeyError)) {
            const backoff = 30_000 * 2 ** (job.attempts - 1);
            await db.from('jobs').update({ status: 'queued', last_error: msg, run_after: new Date(Date.now() + backoff).toISOString(), locked_at: null }).eq('id', job.id);
            summary.retried++;
          } else {
            await db.from('jobs').update({ status: 'failed', last_error: msg, locked_at: null }).eq('id', job.id);
            await db.from('events').insert({ actor: 'worker', kind: 'job.failed', ref_table: 'jobs', ref_id: job.id, data: { kind: job.kind, error: msg, payload: job.payload } });
            if (job.kind === 'research.account') {
              await db.from('campaign_accounts').update({ status: 'failed', stop_reason: `Research error: ${msg}` }).eq('campaign_id', String(job.payload.campaignId)).eq('account_id', String(job.payload.accountId));
            }
            summary.failed++;
          }
        }
      }),
    );
  }
  return summary;
}
