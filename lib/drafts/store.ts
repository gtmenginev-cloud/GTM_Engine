import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { runGuards } from '@/lib/guards/run';
import { loadEffectiveRecipe } from '@/lib/research/load';
import { footer } from './footer';

/**
 * Stores a draft written outside the composer (Claude via MCP): new artifact, version, citations, guards, approval.
 * It goes to the Inbox and through the same guards as any other draft. Nothing is sent.
 */
export async function storeExternalDraft(db: SupabaseClient, args: {
  campaignId: string; accountId: string; personId: string; subject: string; body: string; angle: string | null;
  claims: { text: string; proofCode?: string | null; signalId?: string | null; sourceUrl?: string | null }[]; authorKind: 'claude' | 'user'; authorUserId: string;
  /** Shown after the cohort in the Inbox; default "(Claude)" for MCP drafts, "(Ask)" for Ask drafts (D51). */
  cohortLabel?: string;
}) {
  const { chain } = await loadEffectiveRecipe(db, args.campaignId);
  const { data: owner } = chain.campaign.owner_user_id ? await db.from('profiles').select('full_name').eq('user_id', chain.campaign.owner_user_id).maybeSingle() : { data: null };
  const { data: art, error } = await db.from('artifacts').insert({
    kind: 'email', account_id: args.accountId, person_id: args.personId, campaign_id: args.campaignId, sequence_step: 1,
    cohort: `${chain.breadcrumb.slice(1).join(' › ')} · step 1 ${args.cohortLabel ?? '(Claude)'}`, angle: args.angle, author_user_id: args.authorUserId, author_kind: args.authorKind, status: 'pending_approval',
  }).select('id').single();
  if (error || !art) throw new Error(`artifact insert failed: ${error?.message}`);
  const body = args.body.includes('\n--\n') ? args.body : `${args.body.trim()}${footer(owner?.full_name ?? 'The Indexnine team')}`;
  const { data: ver } = await db.from('artifact_versions').insert({ artifact_id: art.id, version: 1, subject: args.subject, body, model: args.authorKind }).select('id').single();
  const codes = args.claims.map((c) => c.proofCode).filter(Boolean) as string[];
  const { data: proofs } = codes.length ? await db.from('proof_items').select('id, code').in('code', codes) : { data: [] as { id: string; code: string }[] };
  const rows = args.claims.map((c) => ({ artifact_version_id: ver!.id, claim_text: c.text, proof_item_id: proofs?.find((p) => p.code === c.proofCode)?.id ?? null, signal_id: c.signalId ?? null, source_url: c.sourceUrl ?? null }))
    .filter((r) => r.proof_item_id || r.signal_id || r.source_url);
  if (rows.length) await db.from('citations').insert(rows);
  const results = await runGuards(db, art.id, ver!.id, 'draft');
  await db.from('approvals').insert({ artifact_id: art.id, approver_user_id: chain.campaign.owner_user_id, state: 'pending' });
  await db.from('events').insert({ actor: args.authorKind, kind: 'draft.created', ref_table: 'artifacts', ref_id: art.id, data: { campaign_id: args.campaignId, by: args.authorUserId } });
  return { artifactId: art.id, guards: results };
}
