import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { GeminiProvider } from '@/lib/providers/llm/gemini';
import type { LLMProvider } from '@/lib/providers/llm/types';
import { loadDeliverability } from '@/lib/gates/run';
import { INCUMBENT_VENDOR_KEY, JUDGE_SKIPPED_DETAIL, geminiPaid, isRealArtifact } from '@/lib/integrations/n8n/fence';
import { loadEffectiveRecipe } from '@/lib/research/load';
import { runDeterministicGuards } from './deterministic';
import { llmJudge } from './judge';
import type { GuardContext, GuardResult, Phase } from './types';

/** Loads everything the guards need for one artifact version. */
export async function loadGuardContext(db: SupabaseClient, artifactId: string, versionId: string, phase: Phase): Promise<{ ctx: GuardContext; persona: string | null; industry: string | null }> {
  const { data: art } = await db.from('artifacts').select('id, account_id, person_id, campaign_id, sequence_step, angle').eq('id', artifactId).single();
  if (!art) throw new Error('Artifact not found');
  const [{ data: ver }, { data: cites }, { data: proofs }, { data: acc }, { data: person }, { data: clients }, { data: state }, { data: voice }] = await Promise.all([
    db.from('artifact_versions').select('subject, body').eq('id', versionId).single(),
    db.from('citations').select('proof_item_id, signal_id, source_url, claim_text').eq('artifact_version_id', versionId),
    db.from('proof_items').select('id, code, result_text, metric, anon_descriptor, client_name, naming, status, expires_at'),
    db.from('accounts').select('id, name, domain, region, country, parent_account_id, industry').eq('id', art.account_id).single(),
    art.person_id ? db.from('people').select('id, email, title').eq('id', art.person_id).single() : Promise.resolve({ data: null }),
    db.from('accounts').select('name').in('lifecycle', ['Current client', 'Past client']),
    db.from('system_state').select('kill_switch').single(),
    db.from('voice_profiles').select('banned_phrases').eq('owner', 'brand').maybeSingle(),
  ]);
  if (!ver || !acc) throw new Error('Version or account not found');
  const signalIds = (cites ?? []).map((c) => c.signal_id).filter(Boolean) as string[];
  const family = [acc.id, acc.parent_account_id].filter(Boolean) as string[];
  const { data: kids } = await db.from('accounts').select('id').eq('parent_account_id', acc.id);
  family.push(...(kids ?? []).map((k) => k.id));
  const email = person?.email?.toLowerCase() ?? null;
  const [{ data: sigs }, { data: locks }, { data: supE }, { data: supD }, { data: prior }, { data: enr }, recipeR] = await Promise.all([
    signalIds.length ? db.from('signals').select('id, summary, source_url, detected_at, status').in('id', signalIds) : Promise.resolve({ data: [] as never[] }),
    db.from('account_locks').select('lock_type, until, held_by').in('account_id', family),
    email ? db.from('suppressions').select('reason, until').ilike('email', email) : Promise.resolve({ data: [] as never[] }),
    db.from('suppressions').select('reason, until').ilike('domain', acc.domain),
    art.person_id ? db.from('artifacts').select('id, angle, touches!inner(status)').eq('person_id', art.person_id).neq('id', art.id).eq('touches.status', 'sent') : Promise.resolve({ data: [] as never[] }),
    art.person_id ? db.from('sequence_enrollments').select('status, sequences(campaign_id, name)').eq('person_id', art.person_id).eq('status', 'active') : Promise.resolve({ data: [] as never[] }),
    art.campaign_id ? loadEffectiveRecipe(db, art.campaign_id) : Promise.resolve(null),
  ]);
  // Internal-only incumbent vendor (n8n bridge). Every caller passes a service-role client, so RLS does not hide it.
  const { data: vendor } = await db.from('research_answers').select('value, source_url').eq('account_id', acc.id).eq('question_key', INCUMBENT_VENDOR_KEY);
  const live = <T extends { until: string | null }>(xs: T[] | null) => (xs ?? []).find((x) => !x.until || new Date(x.until) > new Date()) ?? null;
  const other = (enr ?? []).find((e) => (e.sequences as unknown as { campaign_id: string } | null)?.campaign_id !== art.campaign_id);
  const mailboxId = recipeR?.chain.campaign.sender_mailbox_id ?? null;
  const deliv = await loadDeliverability(db, mailboxId);
  const { data: mb } = mailboxId ? await db.from('mailboxes').select('status').eq('id', mailboxId).single() : { data: null };

  const ctx: GuardContext = {
    phase,
    draft: { subject: ver.subject ?? '', body: ver.body, step: art.sequence_step ?? 1, angle: art.angle },
    citations: (cites ?? []).map((c) => ({ proofItemId: c.proof_item_id, signalId: c.signal_id, sourceUrl: c.source_url, claimText: c.claim_text })),
    proofItems: (proofs ?? []).map((p) => ({ id: p.id, code: p.code, resultText: p.result_text, metric: p.metric, anonDescriptor: p.anon_descriptor, clientName: p.client_name, naming: p.naming, status: p.status, expiresAt: p.expires_at })),
    signals: (sigs ?? []).map((s) => ({ id: s.id, summary: s.summary, sourceUrl: s.source_url, detectedAt: s.detected_at, status: s.status })),
    clientNames: (clients ?? []).map((c) => c.name),
    account: { name: acc.name, region: acc.region, country: acc.country, locks: (locks ?? []).map((l) => ({ lockType: l.lock_type, until: l.until, heldBy: l.held_by })) },
    recipient: { email, domain: acc.domain, suppressedEmail: live(supE as { reason: string; until: string | null }[]), suppressedDomain: live(supD) },
    history: { angles: (prior ?? []).map((p) => (p as { angle: string | null }).angle).filter(Boolean) as string[] },
    enrollment: { activeElsewhere: other ? (other.sequences as unknown as { name: string }).name : null },
    mailbox: mailboxId ? { sentToday: deliv.sentToday, dailyCap: deliv.dailyCap, bounceRate: deliv.bounceRate, bounceThreshold: deliv.bounceThreshold, status: mb?.status ?? 'disconnected' } : null,
    killSwitch: deliv.killSwitch || Boolean(state?.kill_switch),
    bannedPhrases: voice?.banned_phrases ?? [],
    signalMaxAgeDays: recipeR?.recipe.overrides.signal_max_age_days ?? 60,
    vendorTerms: (vendor ?? []).flatMap((v) => [v.value, v.source_url]).filter((x): x is string => Boolean(x)),
  };
  return { ctx, persona: person?.title ?? null, industry: acc.industry };
}

/**
 * Runs all guards for a version and writes guard_runs. Deterministic first, then the LLM judge (draft phase only,
 * and only if the deterministic guards pass, to save tokens; never for real n8n data without GEMINI_PAID=true). Returns the results; failures are always visible.
 */
export async function runGuards(db: SupabaseClient, artifactId: string, versionId: string, phase: Phase, opts: { llm?: LLMProvider | null; judge?: boolean } = {}): Promise<GuardResult[]> {
  const { ctx, persona, industry } = await loadGuardContext(db, artifactId, versionId, phase);
  const results = runDeterministicGuards(ctx);
  if (phase === 'draft' && opts.judge !== false && !geminiPaid() && (await isRealArtifact(db, artifactId))) {
    // Real-data fence (D65): real prospect data (n8n) never goes to the free-tier Gemini. Deterministic guards still ran.
    results.push({ guard: 'llm_judge', result: 'warn', detail: JUDGE_SKIPPED_DETAIL });
  } else if (phase === 'draft' && opts.judge !== false) {
    let llm = opts.llm;
    if (llm === undefined) llm = process.env.GEMINI_API_KEY ? new GeminiProvider({ db, hardCap: true }) : null;
    if (results.every((r) => r.result !== 'fail')) {
      try {
        results.push(await llmJudge(llm, ctx.draft, { persona, industry, signal: ctx.signals[0]?.summary ?? null }));
      } catch (e) {
        results.push({ guard: 'llm_judge', result: 'warn', detail: `AI judge failed: ${(e as Error).message}` });
      }
    } else results.push({ guard: 'llm_judge', result: 'warn', detail: 'Skipped: fix the failed guards first' });
  }
  await db.from('guard_runs').delete().eq('artifact_version_id', versionId).eq('phase', phase);
  const { error } = await db.from('guard_runs').insert(results.map((r) => ({ artifact_version_id: versionId, phase, guard: r.guard, result: r.result, detail: r.detail })));
  if (error) throw new Error(`guard_runs insert failed: ${error.message}`);
  return results;
}
