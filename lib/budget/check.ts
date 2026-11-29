import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { monthStart } from './summary';

export type Provider = 'apollo' | 'firecrawl' | 'gemini';
export class BudgetExceededError extends Error {
  constructor(public provider: Provider, public scope: 'month' | 'campaign', message: string) {
    super(message);
  }
}
export class KillSwitchError extends Error {}
export class JobsPausedError extends Error {}

type Ctx = { campaignId?: string | null; accountId?: string | null; jobId?: string | null };

/** Units counted for the budget: credits for apollo/firecrawl, USD for gemini. */
async function usedSince(db: SupabaseClient, provider: Provider, sinceIso: string, campaignId?: string | null) {
  let q = db.from('spend_ledger').select('units, est_usd').eq('provider', provider).gte('at', sinceIso);
  if (campaignId) q = q.eq('campaign_id', campaignId);
  const { data, error } = await q;
  if (error) throw new Error(`spend_ledger read failed: ${error.message}`);
  return (data ?? []).reduce((s, r) => s + Number(provider === 'gemini' ? r.est_usd : r.units), 0);
}

/**
 * budget.check(kind, estimate): every external call passes this first (ARCHITECTURE.md "Token discipline").
 * Uses the service-role client. Throws when the kill switch is on, jobs are paused, or a budget would be exceeded.
 * On exceed: pauses background jobs and writes an Admin alert event.
 */
export async function checkBudget(db: SupabaseClient, provider: Provider, estimate: number, ctx: Ctx = {}, opts: { hardCap?: boolean } = {}) {
  const { data: state } = await db.from('system_state').select('kill_switch, jobs_paused, jobs_paused_reason').single();
  if (state?.kill_switch) throw new KillSwitchError('Kill switch is on.');
  if (state?.jobs_paused && !opts.hardCap) throw new JobsPausedError(`Background jobs are paused: ${state.jobs_paused_reason ?? 'budget exceeded'}`);

  const { data: budgets } = await db.from('budgets').select('scope, campaign_id, limit_units, hard_cap_units').eq('provider', provider);
  const checks: { scope: 'month' | 'campaign'; limit: number; used: number }[] = [];
  const month = (budgets ?? []).find((b) => b.scope === 'month');
  if (month) {
    const limit = Number(opts.hardCap ? month.hard_cap_units ?? month.limit_units : month.limit_units);
    checks.push({ scope: 'month', limit, used: await usedSince(db, provider, monthStart().toISOString()) });
  }
  const camp = ctx.campaignId ? (budgets ?? []).find((b) => b.scope === 'campaign' && b.campaign_id === ctx.campaignId) : null;
  if (camp) checks.push({ scope: 'campaign', limit: Number(camp.limit_units), used: await usedSince(db, provider, '1970-01-01', ctx.campaignId) });

  for (const c of checks) {
    if (c.used + estimate > c.limit) {
      const reason = `${provider} ${c.scope} budget: ${round(c.used)} used + ${round(estimate)} needed > ${round(c.limit)} limit`;
      if (c.scope === 'month' && !opts.hardCap) {
        await db.from('system_state').update({ jobs_paused: true, jobs_paused_reason: reason }).eq('singleton', true);
        await db.from('jobs').update({ status: 'paused' }).eq('status', 'queued');
      }
      await db.from('events').insert({ actor: 'system', kind: 'budget.exceeded', data: { provider, scope: c.scope, reason, campaign_id: ctx.campaignId ?? null, alert: 'admin' } });
      throw new BudgetExceededError(provider, c.scope, reason);
    }
  }
  return { ok: true as const, remaining: checks.map((c) => ({ scope: c.scope, left: c.limit - c.used })) };
}

/** Writes the actual spend after the call. */
export async function recordSpend(db: SupabaseClient, provider: Provider, units: number, estUsd: number, detail: string, ctx: Ctx = {}) {
  if (units === 0 && estUsd === 0) return;
  const { error } = await db.from('spend_ledger').insert({
    provider, units, est_usd: estUsd, detail, campaign_id: ctx.campaignId ?? null, account_id: ctx.accountId ?? null, job_id: ctx.jobId ?? null,
  });
  if (error) throw new Error(`spend_ledger insert failed: ${error.message}`);
}

const round = (n: number) => Math.round(n * 100) / 100;
