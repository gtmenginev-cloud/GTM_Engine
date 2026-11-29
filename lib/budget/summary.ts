import 'server-only';
import { createAdminClient } from '@/lib/db/admin';
import type { CreditsSummary } from '@/components/shell/Sidebar';

export function monthStart(d = new Date()) {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

/** Admin only: callers must check can.seeCosts() first. Reads spend_ledger and month budgets. */
export async function getMonthlySpend(): Promise<CreditsSummary> {
  const admin = createAdminClient();
  const since = monthStart().toISOString();
  const [{ data: rows }, { data: budgets }] = await Promise.all([
    admin.from('spend_ledger').select('provider, units, est_usd').gte('at', since),
    admin.from('budgets').select('provider, limit_units').eq('scope', 'month'),
  ]);
  const used = (p: string, f: 'units' | 'est_usd') => (rows ?? []).filter((r) => r.provider === p).reduce((s, r) => s + Number(r[f]), 0);
  const limit = (p: string) => Number((budgets ?? []).find((b) => b.provider === p)?.limit_units ?? 0);
  return {
    apolloUsed: used('apollo', 'units'),
    apolloLimit: limit('apollo'),
    firecrawlUsed: used('firecrawl', 'units'),
    firecrawlLimit: limit('firecrawl'),
    geminiUsd: used('gemini', 'est_usd'),
    geminiLimitUsd: limit('gemini'),
  };
}
