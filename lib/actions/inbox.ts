'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { requireRole, requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { runGuards } from '@/lib/guards/run';
import { enqueue } from '@/lib/jobs/queue';
import { enqueueN8nFeedback } from '@/lib/integrations/n8n/feedback';
import { drainJobs } from '@/lib/jobs/worker';
import { processIncoming } from '@/lib/pipeline/execute';
import { prepareAccount } from '@/lib/outbound/prepare';

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

/** The named approver, or someone they delegated outbound approvals to (GUARDRAILS "Autonomy levels"). */
async function canApprove(userId: string, approverId: string | null) {
  if (!approverId || approverId === userId) return true;
  const admin = createAdminClient();
  const { data } = await admin.from('delegations').select('id, expires_at').eq('from_user', approverId).eq('to_user', userId).like('scope', 'approve:outbound%');
  return (data ?? []).some((d) => !d.expires_at || new Date(d.expires_at) > new Date());
}

async function loadPending(artifactId: string) {
  const admin = createAdminClient();
  const { data: art } = await admin.from('artifacts').select('id, current_version, campaign_id, account_id, person_id, status').eq('id', artifactId).single();
  const { data: appr } = await admin.from('approvals').select('id, approver_user_id, state').eq('artifact_id', artifactId).eq('state', 'pending').maybeSingle();
  if (!art || !appr) throw new Error('Nothing pending for this item');
  const { data: ver } = await admin.from('artifact_versions').select('id, subject, body').eq('artifact_id', artifactId).eq('version', art.current_version).single();
  if (!ver) throw new Error('Version missing');
  return { admin, art, appr, ver };
}

/** Approve: guards are re-checked now; any failure blocks approval. Then the send is queued (executor re-checks again). */
export async function approveDraft(artifactId: string): Promise<R<{ queued: boolean }>> {
  try {
    const user = await requireUser();
    const { admin, art, appr, ver } = await loadPending(artifactId);
    if (!(await canApprove(user.id, appr.approver_user_id))) throw new Error('This item is addressed to someone else. Use Nudge.');
    const guards = await runGuards(admin, art.id, ver.id, 'draft', { judge: false });
    const failed = guards.filter((g) => g.result === 'fail');
    if (failed.length) throw new Error(`Cannot approve: ${failed.map((g) => g.detail).join('; ')}`);
    const { data: camp } = await admin.from('campaigns').select('sender_mailbox_id').eq('id', art.campaign_id).single();
    const { data: person } = await admin.from('people').select('email').eq('id', art.person_id).single();
    await admin.from('approvals').update({ state: 'approved', decided_by: user.id, decided_at: new Date().toISOString(), snapshot: { version: art.current_version, subject: ver.subject, body: ver.body, guards } }).eq('id', appr.id);
    await admin.from('artifacts').update({ status: 'approved' }).eq('id', art.id);
    const { data: touch } = await admin.from('touches').insert({ artifact_id: art.id, mailbox_id: camp?.sender_mailbox_id, to_email: person?.email, status: 'queued' }).select('id').single();
    await enqueue(admin, 'send.touch', { touchId: touch!.id }, `send:${touch!.id}`, { createdBy: user.id });
    await admin.from('events').insert({ actor: user.id, kind: 'approval.approved', ref_table: 'artifacts', ref_id: art.id, data: { version: art.current_version, campaign_id: art.campaign_id } });
    await enqueueN8nFeedback(admin, art.id, 'approved'); // n8n drafts only; never throws (approve similar comes here too)
    after(async () => { await drainJobs(createAdminClient(), { deadlineMs: 30_000 }); });
    revalidatePath('/inbox');
    return { ok: true, queued: true };
  } catch (e) {
    return fail(e);
  }
}

const editInput = z.object({ artifactId: z.string().uuid(), subject: z.string().min(1).max(200), body: z.string().min(1).max(5000) });

/** Any human edit creates a new version and re-runs the guards (GUARDRAILS rule 2). */
export async function editDraft(input: z.input<typeof editInput>): Promise<R<{ failed: string[] }>> {
  try {
    const user = await requireRole((r) => can.operate(r) || r.includes('leadership') || r.includes('seller'));
    const v = editInput.parse(input);
    const { admin, art, ver } = await loadPending(v.artifactId);
    const next = art.current_version + 1;
    const { data: nv, error } = await admin.from('artifact_versions').insert({ artifact_id: art.id, version: next, subject: v.subject, body: v.body, edited_by: user.id }).select('id').single();
    if (error || !nv) throw new Error(error?.message);
    const { data: cites } = await admin.from('citations').select('claim_text, proof_item_id, signal_id, source_url').eq('artifact_version_id', ver.id);
    if (cites?.length) await admin.from('citations').insert(cites.map((c) => ({ ...c, artifact_version_id: nv.id })));
    await admin.from('artifacts').update({ current_version: next }).eq('id', art.id);
    const guards = await runGuards(admin, art.id, nv.id, 'draft');
    await admin.from('events').insert({ actor: user.id, kind: 'draft.edited', ref_table: 'artifacts', ref_id: art.id, data: { version: next } });
    revalidatePath('/inbox');
    return { ok: true, failed: guards.filter((g) => g.result === 'fail').map((g) => g.detail) };
  } catch (e) {
    return fail(e);
  }
}

export async function rejectDraft(artifactId: string, reason: string): Promise<R> {
  try {
    const user = await requireUser();
    if (reason.trim().length < 3) throw new Error('Give a reason so the agent can learn from it.');
    const { admin, art, appr } = await loadPending(artifactId);
    if (!(await canApprove(user.id, appr.approver_user_id))) throw new Error('This item is addressed to someone else.');
    await admin.from('approvals').update({ state: 'rejected', reason, decided_by: user.id, decided_at: new Date().toISOString() }).eq('id', appr.id);
    await admin.from('artifacts').update({ status: 'rejected' }).eq('id', art.id);
    await admin.from('events').insert({ actor: user.id, kind: 'approval.rejected', ref_table: 'artifacts', ref_id: art.id, data: { reason } });
    await enqueueN8nFeedback(admin, art.id, 'rejected', reason); // n8n drafts only; never throws
    revalidatePath('/inbox');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function nudgeApprover(artifactId: string): Promise<R> {
  try {
    const user = await requireUser();
    const admin = createAdminClient();
    const { data: appr } = await admin.from('approvals').select('approver_user_id').eq('artifact_id', artifactId).eq('state', 'pending').single();
    // Slack is deferred (D5); the nudge is logged and shown on the approver's Home.
    await admin.from('events').insert({ actor: user.id, kind: 'approval.nudged', ref_table: 'artifacts', ref_id: artifactId, data: { approver: appr?.approver_user_id } });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Prepare outreach for accounts whose gates 1-3 pass: committee, step-1 draft into the Inbox. */
export async function draftForCampaign(campaignId: string): Promise<R<{ drafted: number; blocked: number; skipped: string[] }>> {
  try {
    const user = await requireRole(can.operate);
    const admin = createAdminClient();
    const { data: ca } = await admin.from('campaign_accounts').select('account_id').eq('campaign_id', campaignId).eq('status', 'passed');
    let drafted = 0, blocked = 0;
    const skipped: string[] = [];
    for (const r of ca ?? []) {
      const out = await prepareAccount(admin, { campaignId, accountId: r.account_id as string, userId: user.id });
      if (out.status === 'drafted') drafted++;
      else if (out.status === 'skipped' && out.draft && 'skipped' in out.draft) skipped.push(out.draft.skipped);
      else blocked++;
    }
    revalidatePath(`/outbound/${campaignId}`);
    revalidatePath('/inbox');
    return { ok: true, drafted, blocked, skipped };
  } catch (e) {
    return fail(e);
  }
}

/** LOCAL DEVELOPMENT ONLY (MOCK mail): inject a reply to a sent touch; it goes through real classification. */
export async function simulateReply(touchId: string, text: string): Promise<R<{ classification: string | null }>> {
  try {
    await requireRole(can.operate);
    if (process.env.MAIL_PROVIDER !== 'mock' || process.env.NODE_ENV === 'production') throw new Error('Simulated replies are only available with MAIL_PROVIDER=mock in development.');
    const r = await processIncoming(createAdminClient(), touchId, { providerMessageId: `mock-reply-${crypto.randomUUID()}`, from: 'prospect@example.com', receivedAt: new Date().toISOString(), text });
    revalidatePath('/inbox');
    return { ok: true, classification: r.classification ?? null };
  } catch (e) {
    return fail(e);
  }
}

/** "Approve N similar after review": approves every other draft in the same cohort whose guards all pass. */
export async function approveSimilar(artifactId: string): Promise<R<{ approved: number; skipped: number }>> {
  try {
    const user = await requireUser();
    const admin = createAdminClient();
    const { data: a } = await admin.from('artifacts').select('cohort').eq('id', artifactId).single();
    const { data: peers } = await admin.from('artifacts').select('id, approvals!inner(approver_user_id, state)').eq('cohort', a?.cohort ?? '').eq('status', 'pending_approval').eq('approvals.state', 'pending').neq('id', artifactId);
    let approved = 0, skipped = 0;
    for (const p of peers ?? []) {
      const ap = (p.approvals as unknown as { approver_user_id: string | null }[])[0];
      if (!(await canApprove(user.id, ap?.approver_user_id ?? null))) { skipped++; continue; }
      const r = await approveDraft(p.id);
      if (r.ok) approved++; else skipped++;
    }
    return { ok: true, approved, skipped };
  } catch (e) {
    return fail(e);
  }
}
