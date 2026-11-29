import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type CampaignRow = {
  id: string; name: string; status: string; breadcrumb: string[]; offerName: string; ownerName: string | null;
  accounts: number; researched: number; gatesPassed: number; sent: number; interested: number; meetings: number; sqls: number; credits: number | null;
  inSequence: number; channels: string | null; parentId: string | null; hasChildren: boolean;
};

/** Campaign scoreboard rows. Counts come from campaign_accounts, gate_results, touches and events. Credits are Admin only. */
export async function listCampaigns(db: SupabaseClient, opts: { withCosts: SupabaseClient | null }): Promise<CampaignRow[]> {
  const [{ data: camps }, { data: offers }, { data: profiles }, { data: ca }, { data: gates }, { data: ev }, { data: enr }] = await Promise.all([
    db.from('campaigns').select('id, name, status, offer_id, parent_campaign_id, owner_user_id, channels').order('created_at'),
    db.from('offers').select('id, name'),
    db.from('profiles').select('user_id, full_name'),
    db.from('campaign_accounts').select('campaign_id, status, stage_reached'),
    db.from('gate_results').select('campaign_id, account_id, gate, result, run_at'),
    db.from('events').select('kind, data').in('kind', ['kpi.contacted', 'kpi.engaged', 'kpi.meeting', 'kpi.qualified_outcome']),
    db.from('sequence_enrollments').select('status, sequences(campaign_id)').eq('status', 'active'),
  ]);
  let spend: { campaign_id: string | null; units: number; provider: string }[] = [];
  if (opts.withCosts) spend = ((await opts.withCosts.from('spend_ledger').select('campaign_id, units, provider').neq('provider', 'gemini')).data ?? []) as typeof spend;
  const byId = new Map((camps ?? []).map((c) => [c.id, c]));
  return (camps ?? []).map((c) => {
    const parent = c.parent_campaign_id ? byId.get(c.parent_campaign_id) : null;
    const offerName = offers?.find((o) => o.id === c.offer_id)?.name ?? '';
    const mine = (ca ?? []).filter((x) => x.campaign_id === c.id);
    const latest = new Map<string, Map<number, string>>();
    for (const g of (gates ?? []).filter((x) => x.campaign_id === c.id).sort((a, b) => a.run_at.localeCompare(b.run_at))) {
      if (!latest.has(g.account_id)) latest.set(g.account_id, new Map());
      latest.get(g.account_id)!.set(g.gate, g.result);
    }
    const gatesPassed = [...latest.values()].filter((m) => [1, 2, 3, 4, 5, 6, 7].every((n) => m.get(n) === 'pass')).length;
    const evc = (k: string) => (ev ?? []).filter((e) => e.kind === k && (e.data as { campaign_id?: string })?.campaign_id === c.id).length;
    return {
      id: c.id, name: c.name, status: c.status, offerName, breadcrumb: [offerName, ...(parent ? [parent.name] : []), c.name],
      ownerName: profiles?.find((p) => p.user_id === c.owner_user_id)?.full_name ?? null,
      accounts: mine.length, researched: mine.filter((x) => ['passed', 'stopped', 'failed', 'contacted'].includes(x.status)).length,
      gatesPassed, sent: evc('kpi.contacted'), interested: evc('kpi.engaged'), meetings: evc('kpi.meeting'), sqls: evc('kpi.qualified_outcome'),
      inSequence: (enr ?? []).filter((e) => (e.sequences as unknown as { campaign_id: string } | null)?.campaign_id === c.id).length,
      channels: c.channels ?? null, parentId: c.parent_campaign_id, hasChildren: (camps ?? []).some((x) => x.parent_campaign_id === c.id),
      credits: opts.withCosts ? spend.filter((s) => s.campaign_id === c.id).reduce((s, x) => s + Number(x.units), 0) : null,
    };
  });
}
