import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type InboxItem = {
  artifactId: string; cohort: string; offerName: string | null; campaignName: string | null; step: number; mailbox: { address: string; provider: string } | null; status: string; createdAt: string; approverId: string | null; approverName: string | null; mine: boolean;
  account: { id: string; name: string }; person: { name: string; title: string | null; email: string | null } | null;
  version: number; subject: string; body: string; confidence: number | null; editedBy: string | null; authorKind: string;
  /** Internal notes from the source system, e.g. n8n's own rule-check findings (shown beside the guards). */
  externalNotes: string | null;
  evidence: { claim: string; kind: 'proof' | 'signal' | 'url'; label: string; url: string | null; status: string | null; naming?: string; text?: string; detectedAt?: string | null }[];
  guards: { guard: string; result: string; detail: string | null; phase: string }[];
  touch: { id: string; status: string; error: string | null; deliveredTo: string | null; provider: string | null; sentAt: string | null } | null;
  replies: { id: string; classification: string | null; excerpt: string | null; receivedAt: string; needsReview: boolean }[];
};

/** Inbox: pending approvals plus recent decided/sent items. Reads with the user's session (RLS). */
export async function loadInbox(db: SupabaseClient, userId: string): Promise<InboxItem[]> {
  const { data: arts } = await db.from('artifacts')
    .select('id, cohort, status, created_at, current_version, author_kind, external_notes, sequence_step, account_id, accounts(id, name), people(full_name, title, email), approvals(approver_user_id, state, decided_at), campaigns(name, offers(name), mailboxes(address, provider))')
    // Stored later steps (status 'draft', e.g. n8n email 2 and 3) are not approval requests until their step comes due.
    .eq('kind', 'email').neq('status', 'draft').order('created_at', { ascending: false }).limit(200);
  if (!arts?.length) return [];
  const ids = arts.map((a) => a.id);
  const [{ data: vers }, { data: profiles }, { data: touches }] = await Promise.all([
    db.from('artifact_versions').select('id, artifact_id, version, subject, body, confidence, edited_by').in('artifact_id', ids),
    db.from('profiles').select('user_id, full_name'),
    db.from('touches').select('id, artifact_id, status, error, delivered_to, provider, sent_at').in('artifact_id', ids),
  ]);
  const cur = new Map((vers ?? []).filter((v) => arts.find((a) => a.id === v.artifact_id)?.current_version === v.version).map((v) => [v.artifact_id, v]));
  const vIds = [...cur.values()].map((v) => v.id);
  const touchIds = (touches ?? []).map((t) => t.id);
  const [{ data: cites }, { data: guards }, { data: replies }] = await Promise.all([
    vIds.length ? db.from('citations').select('artifact_version_id, claim_text, source_url, proof_items(code, status, source_url, naming, result_text), signals(summary, source_url, status, detected_at)').in('artifact_version_id', vIds) : Promise.resolve({ data: [] as never[] }),
    vIds.length ? db.from('guard_runs').select('artifact_version_id, guard, result, detail, phase, created_at').in('artifact_version_id', vIds) : Promise.resolve({ data: [] as never[] }),
    touchIds.length ? db.from('replies').select('id, touch_id, classification, body_excerpt, received_at, needs_review').in('touch_id', touchIds) : Promise.resolve({ data: [] as never[] }),
  ]);
  const name = (id: string | null) => (profiles ?? []).find((p) => p.user_id === id)?.full_name ?? null;
  return arts.map((a) => {
    const v = cur.get(a.id)!;
    const appr = ((a.approvals ?? []) as { approver_user_id: string | null; state: string; decided_at: string | null }[]).sort((x, y) => (y.decided_at ?? '9').localeCompare(x.decided_at ?? '9'))[0];
    const t = (touches ?? []).filter((x) => x.artifact_id === a.id).sort((x, y) => (y.sent_at ?? '').localeCompare(x.sent_at ?? ''))[0] ?? null;
    const p = a.people as unknown as { full_name: string; title: string | null; email: string | null } | null;
    const ev = ((cites ?? []) as unknown as { artifact_version_id: string; claim_text: string; source_url: string | null; proof_items: { code: string; status: string; source_url: string | null; naming: string; result_text: string } | null; signals: { summary: string; source_url: string | null; status: string; detected_at: string } | null }[])
      .filter((c) => c.artifact_version_id === v?.id)
      .map((c) => c.proof_items
        ? { claim: c.claim_text, kind: 'proof' as const, label: c.proof_items.code, url: c.proof_items.source_url, status: c.proof_items.status, naming: c.proof_items.naming, text: c.proof_items.result_text }
        : c.signals ? { claim: c.claim_text, kind: 'signal' as const, label: 'Signal', url: c.signals.source_url, status: c.signals.status, detectedAt: c.signals.detected_at }
        : { claim: c.claim_text, kind: 'url' as const, label: 'Source', url: c.source_url, status: null });
    const seen = new Set<string>();
    return {
      artifactId: a.id, cohort: a.cohort ?? 'Outbound email', status: a.status, createdAt: a.created_at, step: a.sequence_step ?? 1,
      campaignName: (a.campaigns as unknown as { name: string } | null)?.name ?? null,
      offerName: (a.campaigns as unknown as { offers: { name: string } | null } | null)?.offers?.name ?? null,
      mailbox: (a.campaigns as unknown as { mailboxes: { address: string; provider: string } | null } | null)?.mailboxes ?? null,
      approverId: appr?.approver_user_id ?? null, approverName: name(appr?.approver_user_id ?? null), mine: !appr?.approver_user_id || appr.approver_user_id === userId,
      account: a.accounts as unknown as { id: string; name: string }, person: p ? { name: p.full_name, title: p.title, email: p.email } : null,
      version: a.current_version, subject: v?.subject ?? '', body: v?.body ?? '', confidence: v?.confidence ?? null, editedBy: name(v?.edited_by ?? null), authorKind: a.author_kind, externalNotes: a.external_notes ?? null,
      evidence: ev.filter((e) => (seen.has(e.claim + e.label) ? false : (seen.add(e.claim + e.label), true))),
      guards: ((guards ?? []) as { artifact_version_id: string; guard: string; result: string; detail: string | null; phase: string }[]).filter((g) => g.artifact_version_id === v?.id),
      touch: t ? { id: t.id, status: t.status, error: t.error, deliveredTo: t.delivered_to, provider: t.provider, sentAt: t.sent_at } : null,
      replies: ((replies ?? []) as { id: string; touch_id: string; classification: string | null; body_excerpt: string | null; received_at: string; needs_review: boolean }[]).filter((r) => r.touch_id === t?.id).map((r) => ({ id: r.id, classification: r.classification, excerpt: r.body_excerpt, receivedAt: r.received_at, needsReview: r.needs_review })),
    };
  });
}
