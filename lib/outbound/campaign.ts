import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEffectiveRecipe } from '@/lib/research/load';

export type ResearchCell = {
  id: string | null; value: string | null; quote: string | null; sourceUrl: string | null; sourceLabel: string | null; confidence: number; status: string;
  author: string; overridden: boolean; reviewed: boolean; retrievedAt: string | null; expiresAt: string | null; cost: Record<string, unknown> | null;
};
export type ResearchRow = {
  accountId: string; name: string; domain: string; industry: string | null; employees: number | null; status: string; stageReached: number; stopReason: string | null;
  warmPath: string; result: 'Warm' | 'Pass' | 'Review' | 'Fail' | 'Queued';
  /** Accounts added by hand, Apollo or Claude (not the generated seed) are listed first. */
  named: boolean;
  cells: Record<string, ResearchCell>;
};

export async function loadCampaignPage(db: SupabaseClient, admin: SupabaseClient | null, campaignId: string) {
  const { chain, recipe, levels } = await loadEffectiveRecipe(db, campaignId);
  const { data: ca } = await db.from('campaign_accounts').select('account_id, status, stage_reached, stop_reason, accounts(id, name, domain, industry, employees, source)').eq('campaign_id', campaignId);
  const ids = (ca ?? []).map((r) => r.account_id as string);
  const { data: answers } = ids.length
    ? await db.from('research_answers').select('id, account_id, campaign_id, question_key, value, quote, source_url, source_label, confidence, status, author, overridden_by, reviewed_by, retrieved_at, expires_at').in('account_id', ids)
    : { data: [] as never[] };
  const { data: lockRows } = ids.length ? await db.from('account_locks').select('account_id, lock_type, held_by, until').in('account_id', ids) : { data: [] as never[] };
  const locks = (lockRows ?? []) as { account_id: string; lock_type: string; held_by: string | null; until: string | null }[];
  const costs = new Map<string, Record<string, unknown>>();
  if (admin && answers?.length) {
    const { data } = await admin.from('research_answers').select('id, cost').in('id', answers.map((a) => a.id));
    for (const r of data ?? []) costs.set(r.id, r.cost as Record<string, unknown>);
  }
  const rows: ResearchRow[] = (ca ?? []).map((r) => {
    const a = r.accounts as unknown as { id: string; name: string; domain: string; industry: string | null; employees: number | null; source: string | null };
    const cells: Record<string, ResearchCell> = {};
    // Campaign-specific answers win over answers cached from other campaigns.
    const mine = (answers ?? []).filter((x) => x.account_id === r.account_id).sort((x, y) => Number(x.campaign_id === campaignId) - Number(y.campaign_id === campaignId));
    for (const x of mine) {
      cells[x.question_key] = {
        id: x.id, value: x.value, quote: x.quote, sourceUrl: x.source_url, sourceLabel: x.source_label, confidence: x.confidence, status: x.status, author: x.author,
        overridden: Boolean(x.overridden_by), reviewed: Boolean(x.reviewed_by), retrievedAt: x.retrieved_at, expiresAt: x.expires_at, cost: costs.get(x.id) ?? null,
      };
    }
    const lock = locks.find((l) => l.account_id === a.id && l.lock_type !== 'none' && (!l.until || new Date(l.until) > new Date()));
    const warmPath = lock?.lock_type === 'referral' ? (lock.held_by ?? 'Referral').replace(/^Employee referral \((.+)\)$/, '$1') : lock?.lock_type === 'partner' ? `Partner: ${lock.held_by}` : 'None';
    const review = Object.values(cells).some((c) => c.status === 'draft' && !c.reviewed);
    const result: ResearchRow['result'] = lock?.lock_type === 'referral' ? 'Warm' : r.status === 'failed' ? 'Fail' : r.status === 'queued' || r.status === 'researching' ? 'Queued' : review || r.status === 'stopped' ? 'Review' : 'Pass';
    return { accountId: a.id, name: a.name, domain: a.domain, industry: a.industry, employees: a.employees, status: r.status, stageReached: r.stage_reached, stopReason: r.stop_reason, cells, warmPath, result, named: a.source !== 'seed' };
  });
  const order = { Warm: 0, Pass: 1, Review: 2, Fail: 3, Queued: 4 };
  rows.sort((x, y) => Number(y.named) - Number(x.named) || order[x.result] - order[y.result] || Object.keys(y.cells).length - Object.keys(x.cells).length || x.name.localeCompare(y.name));
  const { data: jobs } = await db.from('jobs').select('status, payload').eq('kind', 'research.account').in('status', ['queued', 'running', 'paused']);
  const active = (jobs ?? []).filter((j) => (j.payload as { campaignId?: string }).campaignId === campaignId);
  return {
    chain, recipe, levels, rows,
    jobs: { queued: active.filter((j) => j.status === 'queued').length, running: active.filter((j) => j.status === 'running').length, paused: active.filter((j) => j.status === 'paused').length },
  };
}
