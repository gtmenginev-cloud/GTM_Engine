import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { runGuards } from '@/lib/guards/run';
import { deliveryAddress, mailProvider, senderAddress } from '@/lib/mail';
import { newMessageId } from '@/lib/mail/mime';
import type { MailProvider } from '@/lib/mail/types';
import { geminiPaid, isRealTouch } from '@/lib/integrations/n8n/fence';
import { GeminiProvider } from '@/lib/providers/llm/gemini';
import type { LLMProvider } from '@/lib/providers/llm/types';
import { classifyReply } from '@/lib/replies/classify';
import { enqueueN8nFeedback } from '@/lib/integrations/n8n/feedback';

/**
 * Execute: the only step with external side effects (ARCHITECTURE.md "The shared pipeline").
 * Re-runs every deterministic guard (including the kill switch) in the second before sending, and only sends
 * the exact version that was approved.
 */
export async function executeTouch(db: SupabaseClient, touchId: string, provider: MailProvider = mailProvider()) {
  const { data: t } = await db.from('touches').select('id, artifact_id, mailbox_id, status, to_email').eq('id', touchId).single();
  if (!t) throw new Error('Touch not found');
  if (t.status !== 'queued') return { status: t.status, note: 'Not queued' };
  const { data: art } = await db.from('artifacts').select('id, account_id, person_id, campaign_id, current_version, sequence_step').eq('id', t.artifact_id).single();
  const { data: appr } = await db.from('approvals').select('state, snapshot').eq('artifact_id', t.artifact_id).eq('state', 'approved').order('decided_at', { ascending: false }).limit(1).maybeSingle();
  if (!art || !appr) throw new Error('No approval for this touch');
  const fail = async (status: 'failed' | 'frozen', reason: string) => {
    await db.from('touches').update({ status, error: reason }).eq('id', t.id);
    await db.from('artifacts').update({ status: status === 'frozen' ? 'frozen' : 'blocked' }).eq('id', art.id);
    await db.from('events').insert({ actor: 'system', kind: status === 'frozen' ? 'send.frozen' : 'send.blocked', ref_table: 'touches', ref_id: t.id, data: { reason, campaign_id: art.campaign_id } });
    return { status, note: reason };
  };
  const snap = appr.snapshot as { version: number } | null;
  if (!snap || snap.version !== art.current_version) return fail('failed', 'Draft changed after approval; approve again');

  const { data: ver } = await db.from('artifact_versions').select('id, subject, body').eq('artifact_id', art.id).eq('version', art.current_version).single();
  if (!ver) throw new Error('Version missing');
  const { data: st } = await db.from('system_state').select('kill_switch').single();
  if (st?.kill_switch) return fail('frozen', 'Kill switch is on');

  const results = await runGuards(db, art.id, ver.id, 'send', { judge: false });
  const failed = results.filter((r) => r.result === 'fail');
  if (failed.length) {
    const ks = failed.find((r) => r.guard === 'kill_switch');
    return fail(ks ? 'frozen' : 'failed', failed.map((r) => `${r.guard}: ${r.detail}`).join('; '));
  }

  const [{ data: mb }, { data: person }, { data: owner }] = await Promise.all([
    db.from('mailboxes').select('address').eq('id', t.mailbox_id).single(),
    db.from('people').select('email, full_name').eq('id', art.person_id).single(),
    db.from('campaigns').select('owner_user_id').eq('id', art.campaign_id).single(),
  ]);
  const { data: prof } = owner?.owner_user_id ? await db.from('profiles').select('full_name').eq('user_id', owner.owner_user_id).maybeSingle() : { data: null };
  if (!mb || !person?.email) return fail('failed', 'Missing mailbox or recipient email');
  const { to, redirected } = deliveryAddress(person.email);
  const from = senderAddress(mb.address);
  const messageId = newMessageId(from.split('@')[1] ?? 'indexnine.com');
  const sent = await provider.send({ from, fromName: prof?.full_name ?? 'Indexnine', to, subject: ver.subject ?? '', text: ver.body, messageId });

  const now = new Date().toISOString();
  await db.from('touches').update({ status: 'sent', sent_at: now, provider_message_id: sent.providerMessageId, provider_thread_id: sent.threadId, rfc_message_id: messageId, delivered_to: to, provider: provider.name, error: null }).eq('id', t.id);
  await db.from('artifacts').update({ status: 'sent' }).eq('id', art.id);
  await db.from('campaign_accounts').update({ status: 'contacted' }).eq('campaign_id', art.campaign_id).eq('account_id', art.account_id);
  await db.from('activities').insert({ account_id: art.account_id, person_id: art.person_id, kind: 'email', direction: 'out', summary: `Sent: ${ver.subject}${redirected ? ` (delivered to test mailbox ${to})` : ''}${provider.name === 'mock' ? ' [MOCK: not delivered]' : ''}`, source_ref: `touch:${t.id}`, author: 'system' });
  const { data: seq } = await db.from('sequences').select('id').eq('campaign_id', art.campaign_id).limit(1).maybeSingle();
  if (seq) {
    const { error } = await db.from('sequence_enrollments').insert({ person_id: art.person_id, sequence_id: seq.id, current_step: art.sequence_step ?? 1, status: 'active' });
    if (error) await db.from('sequence_enrollments').insert({ person_id: art.person_id, sequence_id: seq.id, current_step: art.sequence_step ?? 1, status: 'queued' });
  }
  await db.from('events').insert([
    { actor: 'system', kind: 'send.sent', ref_table: 'touches', ref_id: t.id, data: { campaign_id: art.campaign_id, account_id: art.account_id, provider: provider.name, delivered_to: to, redirected } },
    { actor: 'system', kind: 'kpi.contacted', ref_table: 'accounts', ref_id: art.account_id, data: { campaign_id: art.campaign_id } },
  ]);
  await enqueueN8nFeedback(db, art.id, 'sent'); // n8n drafts only; never throws
  return { status: 'sent', note: `Sent via ${provider.name} to ${to}` };
}

/** Stores one incoming reply, classifies it (rules first, then Gemini), and lets the DB trigger apply side effects. */
export async function processIncoming(db: SupabaseClient, touchId: string, msg: { providerMessageId: string; from: string; receivedAt: string; text: string }, llm?: LLMProvider | null) {
  const { data: dup } = await db.from('replies').select('id').eq('provider_message_id', msg.providerMessageId).maybeSingle();
  if (dup) return { id: dup.id, duplicate: true };
  // Real-data fence (D65): a reply to an email for a real (n8n) draft is classified by the rules only on the free tier.
  const fenced = !geminiPaid() && (await isRealTouch(db, touchId));
  const model = fenced ? null : llm !== undefined ? llm : process.env.GEMINI_API_KEY ? new GeminiProvider({ db, hardCap: true }) : null;
  const c = await classifyReply(model, msg.from, msg.text);
  const { data: t } = await db.from('touches').select('artifact_id, artifacts(account_id, person_id, campaign_id)').eq('id', touchId).single();
  const a = t?.artifacts as unknown as { account_id: string; person_id: string; campaign_id: string } | null;
  const { data: r, error } = await db.from('replies').insert({
    touch_id: touchId, provider_message_id: msg.providerMessageId, received_at: msg.receivedAt, classification: c.classification, return_date: c.returnDate,
    body_excerpt: msg.text.slice(0, 1000), needs_review: c.needsReview, classified_by: c.by,
  }).select('id').single();
  if (error) throw new Error(`reply insert failed: ${error.message}`);
  if (t?.artifact_id) await enqueueN8nFeedback(db, t.artifact_id, c.classification === 'bounce' ? 'bounced' : 'replied', c.classification ?? 'needs review'); // n8n drafts only; the reason is the class, never reply text
  if (a) {
    await db.from('activities').insert({ account_id: a.account_id, person_id: a.person_id, kind: 'email', direction: 'in', summary: `Reply (${c.classification ?? 'needs review'}): ${msg.text.slice(0, 140)}`, source_ref: `reply:${r.id}`, author: 'system' });
    if (c.classification === 'interested' || c.classification === 'later') {
      await db.from('events').insert({ actor: 'system', kind: 'kpi.engaged', ref_table: 'accounts', ref_id: a.account_id, data: { campaign_id: a.campaign_id, classification: c.classification } });
    }
  }
  return { id: r.id, duplicate: false, classification: c.classification };
}

/** Job 'replies.fetch': polls threads of touches sent in the last 30 days. */
export async function fetchReplies(db: SupabaseClient) {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data: touches } = await db.from('touches').select('id, provider, provider_thread_id, sent_at, mailbox_id, artifact_id').eq('status', 'sent').gte('sent_at', since).neq('provider', 'mock');
  let n = 0;
  for (const t of touches ?? []) {
    const { data: mb } = await db.from('mailboxes').select('address').eq('id', t.mailbox_id).single();
    const { data: v } = await db.from('artifact_versions').select('subject').eq('artifact_id', t.artifact_id).order('version', { ascending: false }).limit(1).single();
    const provider = mailProvider(t.provider ?? undefined);
    const msgs = await provider.fetchReplies({ threadId: t.provider_thread_id, subject: v?.subject ?? '', sentAt: t.sent_at!, ourAddress: senderAddress(mb?.address ?? '') });
    for (const m of msgs) if (!(await processIncoming(db, t.id, m)).duplicate) n++;
  }
  return { newReplies: n };
}
