import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEffectiveRecipe } from '@/lib/research/load';

export type ResearchCell = {
  id: string | null; value: string | null; quote: string | null; sourceUrl: string | null; confidence: number; status: string;
  author: string; overridden: boolean; reviewed: boolean; retrievedAt: string | null; expiresAt: string | null; cost: Record<string, unknown> | null;
};
export type ResearchRow = {
  accountId: string; name: string; domain: string; industry: string | null; employees: number | null; status: string; stageReached: number; stopReason: string | null;
  cells: Record<string, ResearchCell>;
};

export async function loadCampaignPage(db: SupabaseClient, admin: SupabaseClient | null, campaignId: string) {
  const { chain, recipe, levels } = await loadEffectiveRecipe(db, campaignId);
  const { data: ca } = await db.from('campaign_accounts').select('account_id, status, stage_reached, stop_reason, accounts(id, name, domain, industry, employees)').eq('campaign_id', campaignId);
  const ids = (ca ?? []).map((r) => r.account_id as string);
  const { data: answers } = ids.length
    ? await db.from('research_answers').select('id, account_id, campaign_id, question_key, value, quote, source_url, confidence, status, author, overridden_by, reviewed_by, retrieved_at, expires_at').in('account_id', ids)
    : { data: [] as never[] };
  const costs = new Map<string, Record<string, unknown>>();
  if (admin && answers?.length) {
    const { data } = await admin.from('research_answers').select('id, cost').in('id', answers.map((a) => a.id));
    for (const r of data ?? []) costs.set(r.id, r.cost as Record<string, unknown>);
  }
  const rows: ResearchRow[] = (ca ?? []).map((r) => {
    const a = r.accounts as unknown as { id: string; name: string; domain: string; industry: string | null; employees: number | null };
    const cells: Record<string, ResearchCell> = {};
    // Campaign-specific answers win over answers cached from other campaigns.
    const mine = (answers ?? []).filter((x) => x.account_id === r.account_id).sort((x, y) => Number(x.campaign_id === campaignId) - Number(y.campaign_id === campaignId));
    for (const x of mine) {
      cells[x.question_key] = {
        id: x.id, value: x.value, quote: x.quote, sourceUrl: x.source_url, confidence: x.confidence, status: x.status, author: x.author,
        overridden: Boolean(x.overridden_by), reviewed: Boolean(x.reviewed_by), retrievedAt: x.retrieved_at, expiresAt: x.expires_at, cost: costs.get(x.id) ?? null,
      };
    }
    return { accountId: a.id, name: a.name, domain: a.domain, industry: a.industry, employees: a.employees, status: r.status, stageReached: r.stage_reached, stopReason: r.stop_reason, cells };
  });
  rows.sort((x, y) => x.name.localeCompare(y.name));
  const { data: jobs } = await db.from('jobs').select('status, payload').eq('kind', 'research.account').in('status', ['queued', 'running', 'paused']);
  const active = (jobs ?? []).filter((j) => (j.payload as { campaignId?: string }).campaignId === campaignId);
  return {
    chain, recipe, levels, rows,
    jobs: { queued: active.filter((j) => j.status === 'queued').length, running: active.filter((j) => j.status === 'running').length, paused: active.filter((j) => j.status === 'paused').length },
  };
}
