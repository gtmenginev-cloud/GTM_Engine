import type { SupabaseClient } from '@supabase/supabase-js';
import { VD_CAMPAIGN_NAME, VD_PROOF, VD_SEQUENCE } from './constants';

/**
 * One-off setup for the n8n bridge (PHASE_N8N_BRIDGE.md section 6.1 and 6.5), used by scripts/n8n/*.ts. Not a migration
 * and not seed: it reads the owner and the sender mailbox from the environment at run time, so no address is
 * committed. Each function first returns what it would do; it writes only with `apply: true`. Idempotent.
 */
export type Plan = { actions: string[]; problems: string[] };

/** Offer for the campaign and its proof items (owner decision Q5, 9 Dec): Managed Engineering. */
export const VD_OFFER_CODE = 'A1';

/**
 * Proof items behind the vendor-displacement drafts: anonymized, no client name. The wording mirrors the n8n proof
 * lines and the audit offer; MOCK until the owner confirms it (status stays 'draft' unless `activate` is passed).
 */
export const VD_PROOF_ITEMS = [
  { code: VD_PROOF.costResult, result_text: "One client's 62-person vendor team is now 35, heading to 17.", metric: 'Vendor team 62 to 35, target 17', anon_descriptor: 'a US mid-market client' },
  { code: VD_PROOF.handoverTime, result_text: 'We take over delivery in under 8 weeks.', metric: 'Delivery handover under 8 weeks', anon_descriptor: 'Indexnine delivery handovers' },
  { code: VD_PROOF.auditOffer, result_text: 'A $1,000 delivery audit with an honest keep, renegotiate or switch outcome.', metric: 'Fixed price $1,000', anon_descriptor: 'Indexnine delivery audit offer' },
] as const;

export async function ensureCampaign(db: SupabaseClient, env: Record<string, string | undefined>, opts: { apply: boolean }): Promise<Plan & { campaignId: string | null }> {
  const plan: Plan & { campaignId: string | null } = { actions: [], problems: [], campaignId: null };
  const ownerEmail = (env.N8N_CAMPAIGN_OWNER_EMAIL ?? '').trim().toLowerCase();
  const senderAddress = (env.TEST_SENDER_MAILBOX ?? '').trim().toLowerCase();
  const [{ data: offer }, { data: owner }, { data: boxes }, { data: existing }] = await Promise.all([
    db.from('offers').select('id, name').eq('code', VD_OFFER_CODE).maybeSingle(),
    ownerEmail ? db.from('profiles').select('user_id').ilike('email', ownerEmail).maybeSingle() : Promise.resolve({ data: null }),
    db.from('mailboxes').select('id, address, status'),
    db.from('campaigns').select('id, owner_user_id, sender_mailbox_id').eq('name', VD_CAMPAIGN_NAME).is('parent_campaign_id', null).maybeSingle(),
  ]);
  if (!offer) plan.problems.push(`Offer ${VD_OFFER_CODE} not found`);
  if (!ownerEmail) plan.problems.push('N8N_CAMPAIGN_OWNER_EMAIL is not set (the campaign owner approves the drafts, D37)');
  else if (!owner) plan.problems.push('No profile for N8N_CAMPAIGN_OWNER_EMAIL: that person must sign in once first');
  const box = (boxes ?? []).find((b) => senderAddress && b.address.toLowerCase() === senderAddress) ?? (boxes ?? []).find((b) => b.status === 'active');
  if (!box) plan.problems.push('No sender mailbox: add the TEST_SENDER_MAILBOX mailbox first');

  let campaignId = existing?.id ?? null;
  if (existing) {
    plan.actions.push(`Campaign "${VD_CAMPAIGN_NAME}" exists`);
    if (owner && existing.owner_user_id !== owner.user_id) plan.actions.push('Set the campaign owner from N8N_CAMPAIGN_OWNER_EMAIL');
    if (box && !existing.sender_mailbox_id) plan.actions.push('Set the sender mailbox');
  } else plan.actions.push(`Create campaign "${VD_CAMPAIGN_NAME}" under ${offer?.name ?? VD_OFFER_CODE}, status active, owner from N8N_CAMPAIGN_OWNER_EMAIL, sender mailbox ${box ? 'found' : 'missing'}`);

  const { data: seq } = campaignId ? await db.from('sequences').select('id, sequence_steps(step_order)').eq('campaign_id', campaignId).maybeSingle() : { data: null };
  const haveSteps = new Set(((seq?.sequence_steps ?? []) as { step_order: number }[]).map((s) => s.step_order));
  const missingSteps = VD_SEQUENCE.filter((s) => !haveSteps.has(s.step));
  if (missingSteps.length) plan.actions.push(`${seq ? 'Add' : 'Create the sequence with'} steps ${missingSteps.map((s) => `${s.step} ${s.channel} day ${s.day}`).join(', ')}`);

  if (!opts.apply || plan.problems.length) {
    plan.campaignId = campaignId;
    return plan;
  }
  if (!campaignId) {
    const { data, error } = await db.from('campaigns').insert({
      offer_id: offer!.id, name: VD_CAMPAIGN_NAME, region: 'US', owner_user_id: owner!.user_id, sender_mailbox_id: box!.id, status: 'active',
      brief: 'US mid-market, non-IT companies whose software is run by an offshore vendor paid per head. Research and drafts come from n8n; approval and sending happen here.', channels: 'Email, LinkedIn (manual)',
    }).select('id').single();
    if (error) throw new Error(`campaign insert failed: ${error.message}`);
    campaignId = data.id;
  } else {
    await db.from('campaigns').update({ owner_user_id: owner!.user_id, ...(existing?.sender_mailbox_id ? {} : { sender_mailbox_id: box!.id }) }).eq('id', campaignId);
  }
  let seqId = seq?.id as string | undefined;
  if (!seqId) {
    const { data, error } = await db.from('sequences').insert({ campaign_id: campaignId, name: `${VD_CAMPAIGN_NAME} sequence` }).select('id').single();
    if (error) throw new Error(`sequence insert failed: ${error.message}`);
    seqId = data.id;
  }
  if (missingSteps.length) {
    const { error } = await db.from('sequence_steps').insert(missingSteps.map((s) => ({ sequence_id: seqId, step_order: s.step, channel: s.channel, day_offset: s.day, template: s.template })));
    if (error) throw new Error(`sequence steps insert failed: ${error.message}`);
  }
  plan.campaignId = campaignId;
  return plan;
}

/** Creates the missing proof items. `activate` makes them citable (only after the owner confirms the wording). */
export async function ensureProofItems(db: SupabaseClient, opts: { apply: boolean; activate?: boolean }): Promise<Plan & { created: string[] }> {
  const plan: Plan & { created: string[] } = { actions: [], problems: [], created: [] };
  const [{ data: offer }, { data: have }] = await Promise.all([
    db.from('offers').select('id').eq('code', VD_OFFER_CODE).maybeSingle(),
    db.from('proof_items').select('code, status, result_text').in('code', VD_PROOF_ITEMS.map((p) => p.code)),
  ]);
  if (!offer) plan.problems.push(`Offer ${VD_OFFER_CODE} not found`);
  for (const p of VD_PROOF_ITEMS) {
    const cur = (have ?? []).find((h) => h.code === p.code);
    if (!cur) plan.actions.push(`Create ${p.code} (${opts.activate ? 'active' : 'draft'}): "${p.result_text}"`);
    else if (cur.result_text !== p.result_text) plan.actions.push(`${p.code} exists with different wording; left unchanged`);
    else if (opts.activate && cur.status !== 'active') plan.actions.push(`Activate ${p.code}`);
    else plan.actions.push(`${p.code} exists (${cur.status})`);
  }
  if (!opts.apply || plan.problems.length) return plan;
  for (const p of VD_PROOF_ITEMS) {
    const cur = (have ?? []).find((h) => h.code === p.code);
    const status = opts.activate ? 'active' : 'draft';
    if (!cur) {
      const { error } = await db.from('proof_items').insert({ ...p, offer_id: offer!.id, naming: 'anonymized', confidence: 90, status, verified_at: opts.activate ? new Date().toISOString() : null });
      if (error) throw new Error(`proof item ${p.code} insert failed: ${error.message}`);
      plan.created.push(p.code);
    } else if (opts.activate && cur.status !== 'active' && cur.result_text === p.result_text) {
      await db.from('proof_items').update({ status: 'active', verified_at: new Date().toISOString() }).eq('code', p.code);
    }
  }
  return plan;
}
