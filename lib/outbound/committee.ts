import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApolloProvider, mapEmailStatus } from '@/lib/providers/people/apollo';

/** Title → committee role. CTO and VP Engineering champion; CFO and CIO hold the budget. */
export function committeeRoleFor(title: string | null): 'champion' | 'economic_buyer' | 'technical_buyer' | 'influencer' | null {
  const t = (title ?? '').toLowerCase();
  if (/\b(cfo|chief financial|cio|chief information|ceo|chief executive|coo)\b/.test(t)) return 'economic_buyer';
  if (/\b(cto|chief technology|vp,? engineering|vice president,? engineering|svp engineering|head of engineering)\b/.test(t)) return 'champion';
  if (/\b(director|head)\b/.test(t)) return 'technical_buyer';
  if (/\b(manager|lead)\b/.test(t)) return 'influencer';
  return null;
}

/**
 * Committee mapping from Apollo (Phase 2). Free people search at the account's domain for the recipe's personas,
 * then email-only enrichment (1 credit each) for one champion and one economic buyer. Research first, enrich second.
 * Skips accounts that already have both roles.
 */
export async function mapCommittee(db: SupabaseClient, args: { campaignId: string; accountId: string; personas: string[] }) {
  const { data: acc } = await db.from('accounts').select('id, domain').eq('id', args.accountId).single();
  if (!acc) throw new Error('Account not found');
  const { data: existing } = await db.from('people').select('committee_role, email_status, status').eq('account_id', acc.id).eq('status', 'active');
  const has = (r: string) => (existing ?? []).some((p) => p.committee_role === r && p.email_status === 'verified');
  if (has('champion') && has('economic_buyer')) return { added: 0, enriched: 0, note: 'Committee already mapped' };

  const apollo = new ApolloProvider({ db, campaignId: args.campaignId, accountId: acc.id });
  const { people } = await apollo.searchPeople({ domains: [acc.domain], titles: args.personas, seniorities: ['c_suite', 'vp', 'head', 'director'], perPage: 25 });
  const pickRole = (role: string) => people.find((p) => p.hasEmail && committeeRoleFor(p.title) === role);
  let added = 0;
  let enriched = 0;
  for (const role of ['champion', 'economic_buyer'] as const) {
    if (has(role)) continue;
    const hit = pickRole(role);
    if (!hit) continue;
    const p = await apollo.enrichPersonEmail(hit.id);
    if (!p) continue;
    enriched++;
    const { error } = await db.from('people').upsert({
      account_id: acc.id, full_name: p.name || hit.firstName, title: p.title ?? hit.title, seniority: p.seniority, email: p.email, email_status: mapEmailStatus(p.emailStatus),
      committee_role: role, status: 'active', apollo_id: p.id, enriched_at: new Date().toISOString(), is_synthetic: false,
    }, { onConflict: 'apollo_id' });
    if (!error) added++;
  }
  await db.from('events').insert({ actor: 'agent', kind: 'committee.mapped', ref_table: 'accounts', ref_id: acc.id, data: { campaign_id: args.campaignId, found: people.length, added, enriched } });
  return { added, enriched, note: `${people.length} people found at ${acc.domain}` };
}
