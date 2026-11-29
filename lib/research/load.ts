import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { mergeRecipes, type RecipeInput } from './recipe';
import type { EffectiveRecipe } from './schema';

export type CampaignChain = {
  campaign: { id: string; name: string; offer_id: string; parent_campaign_id: string | null; region: string | null; status: string; credit_budget: number; brief: string | null; owner_user_id: string | null; sender_mailbox_id: string | null };
  parent: { id: string; name: string } | null;
  offer: { id: string; code: string; name: string };
  /** Offer › Campaign › Sub-campaign (PRODUCT.md). */
  breadcrumb: string[];
};

export async function loadCampaignChain(db: SupabaseClient, campaignId: string): Promise<CampaignChain> {
  const { data: c, error } = await db.from('campaigns').select('id, name, offer_id, parent_campaign_id, region, status, credit_budget, brief, owner_user_id, sender_mailbox_id').eq('id', campaignId).single();
  if (error || !c) throw new Error(`Campaign not found: ${error?.message ?? campaignId}`);
  const [{ data: parent }, { data: offer }] = await Promise.all([
    c.parent_campaign_id ? db.from('campaigns').select('id, name').eq('id', c.parent_campaign_id).single() : Promise.resolve({ data: null }),
    db.from('offers').select('id, code, name').eq('id', c.offer_id).single(),
  ]);
  if (!offer) throw new Error('Offer not found');
  return { campaign: c, parent, offer, breadcrumb: [offer.name, ...(parent ? [parent.name] : []), c.name] };
}

export async function loadRecipeLevels(db: SupabaseClient, chain: CampaignChain) {
  const refs = [chain.offer.id, ...(chain.parent ? [chain.parent.id] : []), chain.campaign.id];
  const { data } = await db.from('research_recipes').select('id, level, ref_id, questions, overrides').in('ref_id', refs);
  const find = (level: string, ref: string) => (data ?? []).find((r) => r.level === level && r.ref_id === ref) ?? null;
  const offer = find('offer', chain.offer.id);
  const campaign = chain.parent ? find('campaign', chain.parent.id) : find('campaign', chain.campaign.id);
  const sub = chain.parent ? find('subcampaign', chain.campaign.id) : null;
  return { offer, campaign, sub, ownLevel: (chain.parent ? 'subcampaign' : 'campaign') as 'campaign' | 'subcampaign' };
}

export async function loadEffectiveRecipe(db: SupabaseClient, campaignId: string): Promise<{ chain: CampaignChain; recipe: EffectiveRecipe; levels: Awaited<ReturnType<typeof loadRecipeLevels>> }> {
  const chain = await loadCampaignChain(db, campaignId);
  const levels = await loadRecipeLevels(db, chain);
  const asInput = (r: typeof levels.offer, level: 'offer' | 'campaign' | 'subcampaign'): RecipeInput => (r ? { level, questions: r.questions, overrides: r.overrides } : null);
  const recipe = mergeRecipes([asInput(levels.offer, 'offer'), asInput(levels.campaign, 'campaign'), asInput(levels.sub, 'subcampaign')]);
  return { chain, recipe, levels };
}
