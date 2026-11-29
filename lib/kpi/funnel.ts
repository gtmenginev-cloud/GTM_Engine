import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** KPI 4: Campaign-to-Qualified-Outcome Conversion. Every number is a count over `events` (D28). */
export const FUNNEL = [
  { kind: 'kpi.signal', label: 'Signals' },
  { kind: 'kpi.icp_qualified', label: 'ICP qualified' },
  { kind: 'kpi.contacted', label: 'Contacted' },
  { kind: 'kpi.engaged', label: 'Engaged' },
  { kind: 'kpi.meeting', label: 'Meeting' },
  { kind: 'kpi.qualified_outcome', label: 'Qualified outcome' },
] as const;

export type Funnel = { counts: Record<string, number>; conversion: number | null; engagedRate: number | null };
export type KpiPanel = { baseline: Funnel; current: Funnel; baselineCampaigns: string[]; researchMinutesPerAccount: number | null };

const empty = () => Object.fromEntries(FUNNEL.map((f) => [f.kind, 0])) as Record<string, number>;
function finish(counts: Record<string, number>): Funnel {
  const c = counts['kpi.contacted'];
  return { counts, conversion: c ? counts['kpi.qualified_outcome'] / c : null, engagedRate: c ? counts['kpi.engaged'] / c : null };
}

/** Baseline = events flagged `baseline` (past waves, researched by hand). Current = everything else. */
export async function loadKpi(db: SupabaseClient, opts: { campaignIds?: string[] } = {}): Promise<KpiPanel> {
  const rows: { kind: string; data: { campaign_id?: string; baseline?: boolean } }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('events').select('kind, data').like('kind', 'kpi.%').range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as typeof rows));
    if (!data || data.length < 1000) break;
  }
  const base = empty(), cur = empty();
  const baseCamps = new Set<string>();
  for (const r of rows) {
    if (opts.campaignIds && !opts.campaignIds.includes(r.data?.campaign_id ?? '')) continue;
    if (!(r.kind in base)) continue;
    if (r.data?.baseline) { base[r.kind]++; if (r.data.campaign_id) baseCamps.add(r.data.campaign_id); } else cur[r.kind]++;
  }
  // Research time per account: queue to finish of each research job (agent time; the baseline was done by hand).
  const { data: jobs } = await db.from('jobs').select('payload, created_at, updated_at, status').eq('kind', 'research.account').eq('status', 'done').limit(500);
  const mins = (jobs ?? []).map((j) => (new Date(j.updated_at).getTime() - new Date(j.created_at).getTime()) / 60000).filter((m) => m >= 0 && m < 120);
  const { data: names } = baseCamps.size ? await db.from('campaigns').select('name').in('id', [...baseCamps]) : { data: [] as { name: string }[] };
  return { baseline: finish(base), current: finish(cur), baselineCampaigns: (names ?? []).map((n) => n.name), researchMinutesPerAccount: mins.length ? Math.round((mins.reduce((a, b) => a + b, 0) / mins.length) * 10) / 10 : null };
}
