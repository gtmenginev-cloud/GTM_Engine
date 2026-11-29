'use server';

import { revalidatePath } from 'next/cache';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { runAndSaveGates } from '@/lib/gates/run';
import { loadEffectiveRecipe } from '@/lib/research/load';

/** Runs the 7 gates for every account in the campaign (or the given ones). Writes gate_results. */
export async function runGatesForCampaign(campaignId: string, accountIds?: string[]): Promise<{ ok: true; ran: number } | { ok: false; error: string }> {
  try {
    const user = await requireRole(can.operate);
    const admin = createAdminClient();
    const { recipe, chain } = await loadEffectiveRecipe(admin, campaignId);
    let ids = accountIds;
    if (!ids?.length) ids = ((await admin.from('campaign_accounts').select('account_id').eq('campaign_id', campaignId)).data ?? []).map((r) => r.account_id as string);
    for (const id of ids) await runAndSaveGates(admin, campaignId, id, { recipe, mailboxId: chain.campaign.sender_mailbox_id });
    await admin.from('events').insert({ actor: user.id, kind: 'gates.run', ref_table: 'campaigns', ref_id: campaignId, data: { accounts: ids.length } });
    revalidatePath(`/outbound/${campaignId}`);
    return { ok: true, ran: ids.length };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
