import type { SupabaseClient } from '@supabase/supabase-js';
import { BRIEF_KEYS } from '@/lib/integrations/n8n/constants';
import { briefFromAnswers, type BriefRow } from '@/lib/integrations/n8n/brief-view';
import type { AccountBrief } from '@/components/ResearchBrief';

/**
 * Research briefs for one campaign's accounts (Vendor displacement tab, PHASE_CLAUDE_RESEARCH.md section 5). Read with
 * the signed-in user's client, so RLS decides what is visible. Newest first, at most `limit` accounts.
 */
export async function loadCampaignBriefs(db: SupabaseClient, campaignId: string, limit = 50): Promise<AccountBrief[]> {
  const { data } = await db.from('research_answers')
    .select('account_id, campaign_id, question_key, value, retrieved_at, accounts(name)')
    .eq('campaign_id', campaignId).in('question_key', Object.values(BRIEF_KEYS))
    .order('retrieved_at', { ascending: false }).limit(limit * 3);
  const byAccount = new Map<string, { name: string; rows: BriefRow[] }>();
  for (const r of (data ?? []) as unknown as (BriefRow & { account_id: string; accounts: { name: string } | null })[]) {
    const e = byAccount.get(r.account_id) ?? { name: r.accounts?.name ?? 'Account', rows: [] };
    e.rows.push(r);
    byAccount.set(r.account_id, e);
  }
  const out: AccountBrief[] = [];
  for (const [accountId, e] of byAccount) {
    const view = briefFromAnswers(e.rows);
    if (view) out.push({ accountId, accountName: e.name, view });
  }
  return out.sort((a, b) => (b.view.at ?? '').localeCompare(a.view.at ?? '')).slice(0, limit);
}
