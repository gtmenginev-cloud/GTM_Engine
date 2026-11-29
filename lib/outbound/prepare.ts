import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { composeStep1 } from '@/lib/drafts/compose';
import { chosenContacts } from '@/lib/gates/gates';
import { loadGateFacts, runAndSaveGates } from '@/lib/gates/run';
import type { LLMProvider } from '@/lib/providers/llm/types';
import { loadEffectiveRecipe } from '@/lib/research/load';
import { mapCommittee } from './committee';

/**
 * Prepare outreach for one account (job 'draft.account'): gates 1-3 must pass; then map the committee if needed,
 * re-check gates 4-5, draft step 1 to the chosen contact (goes to the Inbox), and run all gates again.
 */
export async function prepareAccount(db: SupabaseClient, args: { campaignId: string; accountId: string; userId: string | null }, opts: { llm?: LLMProvider; skipCommittee?: boolean } = {}) {
  const { recipe, chain } = await loadEffectiveRecipe(db, args.campaignId);
  const ctx = { recipe, mailboxId: chain.campaign.sender_mailbox_id };
  let gates = await runAndSaveGates(db, args.campaignId, args.accountId, ctx);
  if (gates.slice(0, 3).some((g) => g.result !== 'pass')) return { status: 'blocked', gates };
  if (!opts.skipCommittee && gates.slice(3, 5).some((g) => g.result !== 'pass') && process.env.APOLLO_API_KEY) {
    await mapCommittee(db, { campaignId: args.campaignId, accountId: args.accountId, personas: recipe.overrides.personas ?? ['CTO', 'VP Engineering', 'CFO'] });
    gates = await runAndSaveGates(db, args.campaignId, args.accountId, ctx);
  }
  if (gates.slice(3, 5).some((g) => g.result !== 'pass')) return { status: 'blocked', gates };
  const facts = await loadGateFacts(db, args.campaignId, args.accountId, ctx);
  const to = chosenContacts(facts).find((p) => p.emailStatus === 'verified' && !p.suppressed);
  if (!to) return { status: 'blocked', gates };
  const draft = await composeStep1(db, { campaignId: args.campaignId, accountId: args.accountId, personId: to.id, authorUserId: args.userId }, opts.llm);
  gates = await runAndSaveGates(db, args.campaignId, args.accountId, ctx);
  return { status: 'skipped' in draft ? 'skipped' : 'drafted', draft, gates };
}
