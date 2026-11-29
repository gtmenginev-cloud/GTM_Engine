import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { GATE_NAMES } from './gates';

export type GateBoard = {
  gates: { gate: number; name: string; pass: number; fail: number; blocked: number }[];
  accounts: { accountId: string; name: string; firstOpen: number | null; results: { gate: number; result: string; reason: string }[]; runAt: string | null }[];
};

/** Latest gate results per account for a campaign. */
export async function loadGateBoard(db: SupabaseClient, campaignId: string): Promise<GateBoard> {
  const [{ data: ca }, { data: gr }] = await Promise.all([
    db.from('campaign_accounts').select('account_id, accounts(name)').eq('campaign_id', campaignId),
    db.from('gate_results').select('account_id, gate, result, reason, run_at').eq('campaign_id', campaignId).order('run_at', { ascending: false }),
  ]);
  const latestRun = new Map<string, string>();
  for (const g of gr ?? []) if (!latestRun.has(g.account_id)) latestRun.set(g.account_id, g.run_at);
  const accounts = (ca ?? []).map((r) => {
    const run = latestRun.get(r.account_id as string) ?? null;
    const results = (gr ?? []).filter((g) => g.account_id === r.account_id && g.run_at === run).sort((a, b) => a.gate - b.gate).map((g) => ({ gate: g.gate, result: g.result, reason: g.reason }));
    const open = results.find((x) => x.result !== 'pass');
    return { accountId: r.account_id as string, name: (r.accounts as unknown as { name: string }).name, firstOpen: results.length ? (open?.gate ?? null) : 0, results, runAt: run };
  });
  const gates = GATE_NAMES.map((name, i) => {
    const n = i + 1;
    const rs = accounts.map((a) => a.results.find((x) => x.gate === n)?.result);
    return { gate: n, name, pass: rs.filter((x) => x === 'pass').length, fail: rs.filter((x) => x === 'fail').length, blocked: rs.filter((x) => x === 'blocked').length };
  });
  accounts.sort((a, b) => (a.firstOpen ?? 99) - (b.firstOpen ?? 99) || a.name.localeCompare(b.name));
  return { gates, accounts };
}
