import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { footer } from '@/lib/drafts/footer';
import { storeExternalDraft } from '@/lib/drafts/store';
import { mentionsVendor } from '@/lib/guards/deterministic';
import { syncItem, issuePaths, type SyncItem, type SyncResult } from './contract';
import { BRIEF_KEYS, N8N_COHORT_LABEL, VD_CAMPAIGN_NAME, VD_PROOF, externalRef } from './constants';
import { INCUMBENT_VENDOR_KEY } from './fence';
import { makeScrub } from './scrub';

export { N8N_COHORT_LABEL, VD_CAMPAIGN_NAME, VD_PROOF, VD_SEQUENCE, externalRef } from './constants';

/**
 * n8n -> GTM Engine sync (PHASE_N8N_BRIDGE.md section 6). Called by the route with the service-role client after the
 * bearer check. Per item, in order: campaign, account, campaign_accounts, person, hook signal, research answers
 * (incumbent vendor internal only), step-1 draft through storeExternalDraft (guards, Inbox approval), steps 2 and 3
 * as stored drafts, LinkedIn notes for the manual tasks, one event with ids only.
 *
 * Every row is real prospect data: accounts get source 'n8n', is_synthetic false and an external_ref, which puts them
 * and everything under them behind the real-data fence (D65). Nothing here calls a model; the AI judge is skipped by
 * runGuards for these artifacts. Nothing is sent: sending stays behind approval, guards and the test mailbox (D35).
 * Request bodies are never logged: logs carry counts, ids and error codes only.
 */
type Campaign = { id: string; owner_user_id: string | null; name: string; breadcrumb: string };

export async function findVdCampaign(db: SupabaseClient): Promise<Campaign | null> {
  const { data } = await db.from('campaigns').select('id, owner_user_id, name, parent_campaign_id').eq('name', VD_CAMPAIGN_NAME).is('parent_campaign_id', null).limit(1).maybeSingle();
  return data ? { id: data.id, owner_user_id: data.owner_user_id, name: data.name, breadcrumb: data.name } : null;
}

const ROLE_TO_COMMITTEE: Record<string, string> = { CEO: 'economic_buyer', CFO: 'economic_buyer', COO: 'champion', CTO: 'technical_buyer', CIO: 'technical_buyer' };
export const committeeRole = (roleType?: string) => ROLE_TO_COMMITTEE[(roleType ?? '').trim().toUpperCase()] ?? 'influencer';

export function emailStatus(s?: string): 'verified' | 'catch_all' | 'invalid' | 'unknown' {
  const v = (s ?? '').trim().toLowerCase().replace(/[-\s]/g, '_');
  if (v === 'verified') return 'verified';
  if (v === 'catch_all' || v === 'accept_all') return 'catch_all';
  if (v === 'invalid' || v === 'bounced' || v === 'unavailable') return 'invalid';
  return 'unknown';
}

/** "220M", "1.2B", "$45,000,000", 220000000 → USD; anything else → null. */
export function parseRevenue(s?: string): number | null {
  if (!s) return null;
  const m = /^\$?\s*([\d,.]+)\s*(k|m|mm|million|b|bn|billion)?\s*$/i.exec(s.trim());
  if (!m) return null;
  const n = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const unit = (m[2] ?? '').toLowerCase();
  const mult = unit === 'k' ? 1e3 : ['m', 'mm', 'million'].includes(unit) ? 1e6 : ['b', 'bn', 'billion'].includes(unit) ? 1e9 : 1;
  return Math.round(n * mult);
}

const isUS = (country?: string) => /^(united states( of america)?|usa?|u\.s\.a?\.?)$/i.test((country ?? '').trim());
const CONFIDENCE: Record<string, number> = { high: 85, medium: 60, low: 35 };

/** Citations for the step-1 draft: the proof line the variant uses, the audit offer if the email makes it, the hook signal. */
export function step1Claims(item: SyncItem, proofIds: Map<string, string>, signalId: string | null) {
  const body = item.sequence.email1.body;
  const claims: { text: string; proofCode?: string; signalId?: string }[] = [];
  const proofCode = item.sequence.variant === 'A' ? VD_PROOF.costResult : VD_PROOF.handoverTime;
  if (proofIds.has(proofCode)) claims.push({ text: item.sequence.proofLine ?? (item.sequence.variant === 'A' ? 'Vendor team reduction' : 'Delivery handover time'), proofCode });
  if (/\$\s?1,?000\b|delivery audit/i.test(body) && proofIds.has(VD_PROOF.auditOffer)) claims.push({ text: 'Delivery audit offer', proofCode: VD_PROOF.auditOffer });
  if (signalId && item.contact.hook) claims.push({ text: item.contact.hook, signalId });
  return claims;
}

type Created = { accountId?: string; personId?: string; signalId?: string; artifactIds: string[] };

async function must<T>(p: PromiseLike<{ data: T; error: { code?: string; message: string } | null }>, what: string): Promise<NonNullable<T>> {
  const { data, error } = await p;
  if (error || data === null || data === undefined) throw new SyncError(`${what} failed${error?.code ? ` (${error.code})` : ''}`);
  return data as NonNullable<T>;
}
/** Errors with a message written here (no row values), safe to return to n8n and to log. */
export class SyncError extends Error {}

async function syncOne(db: SupabaseClient, campaign: Campaign, item: SyncItem, created: Created): Promise<SyncResult> {
  const key = item.sequenceKey;
  const ref1 = externalRef.email(key, 1);
  const { data: dup } = await db.from('artifacts').select('id').eq('external_ref', ref1).maybeSingle();
  if (dup) return { sequenceKey: key, status: 'duplicate', artifactId: dup.id };

  // Account (by domain) -----------------------------------------------------------------------------------------------
  const a = item.account;
  const { data: existingAcc } = await db.from('accounts').select('id, external_ref, source').eq('domain', a.domain).maybeSingle();
  let accountId: string;
  if (existingAcc) {
    accountId = existingAcc.id;
    // Already in the CRM: keep its data, but mark it as carrying real n8n data (this puts it behind the fence).
    if (!existingAcc.external_ref) await must(db.from('accounts').update({ external_ref: a.domain, is_synthetic: false, source: existingAcc.source ?? 'n8n' }).eq('id', accountId).select('id').single(), 'account update');
  } else {
    const row = await must(db.from('accounts').insert({
      name: a.company, domain: a.domain, industry: a.industry ?? null, employees: a.employees ?? null, country: a.country ?? null, region: isUS(a.country) ? 'US' : null,
      revenue_usd: parseRevenue(a.revenue), source: 'n8n', is_synthetic: false, external_ref: a.domain,
    }).select('id').single(), 'account insert');
    accountId = row.id;
    created.accountId = accountId;
  }
  await db.from('campaign_accounts').upsert({ campaign_id: campaign.id, account_id: accountId, status: 'passed', stage_reached: 2 }, { onConflict: 'campaign_id,account_id', ignoreDuplicates: true });

  // Person (by Apollo person id) ------------------------------------------------------------------------------------
  const c = item.contact;
  const { data: existingPerson } = await db.from('people').select('id, account_id').or(`external_ref.eq."${c.apolloPersonId.replace(/"/g, '')}",apollo_id.eq."${c.apolloPersonId.replace(/"/g, '')}"`).limit(1).maybeSingle();
  const personFields = { full_name: c.fullName, title: c.title ?? null, email: c.email, email_status: emailStatus(c.emailStatus), committee_role: committeeRole(c.roleType) };
  let personId: string;
  if (existingPerson) {
    if (existingPerson.account_id && existingPerson.account_id !== accountId) throw new SyncError('person already belongs to another account');
    personId = existingPerson.id;
    await must(db.from('people').update({ ...personFields, account_id: accountId, external_ref: c.apolloPersonId, apollo_id: c.apolloPersonId }).eq('id', personId).select('id').single(), 'person update');
  } else {
    const row = await must(db.from('people').insert({ ...personFields, account_id: accountId, apollo_id: c.apolloPersonId, external_ref: c.apolloPersonId, status: 'active' }).select('id').single(), 'person insert');
    personId = row.id;
    created.personId = personId;
  }

  // Hook signal and research answers ------------------------------------------------------------------------------
  const now = new Date().toISOString();
  let signalId: string | null = null;
  if (c.hook) {
    const { data: sameSig } = await db.from('signals').select('id').eq('account_id', accountId).eq('kind', 'news').eq('summary', c.hook).eq('status', 'active').limit(1).maybeSingle();
    if (sameSig) signalId = sameSig.id;
    else {
      const row = await must(db.from('signals').insert({ account_id: accountId, kind: 'news', summary: c.hook, source_url: c.hookSource ?? null, confidence: 70, detected_at: now, status: 'active' }).select('id').single(), 'signal insert');
      signalId = row.id;
      created.signalId = row.id;
    }
  }
  // The brief is readable more widely than the incumbent vendor (D70): any vendor mention is replaced before storing.
  const scrubVendor = makeScrub([item.vendor.name, ...(item.vendor.website ? [item.vendor.website] : [])]);
  const answers = [
    { question_key: 'platform', value: a.platformName, quote: a.whatVendorRuns ?? null, source_url: a.evidenceUrl ?? a.briefSources?.[0] ?? null, confidence: 70 },
    { question_key: 'platform_users', value: a.platformUsers, quote: null, source_url: a.briefSources?.[0] ?? null, confidence: 70 },
    { question_key: 'in_house_engineering', value: a.inHouseEngineering, quote: null, source_url: a.briefSources?.[0] ?? null, confidence: 70 },
    { question_key: 'relationship_confidence', value: a.relationshipConfidence, quote: a.confidenceReason ?? null, source_url: a.evidenceUrl ?? null, confidence: CONFIDENCE[a.relationshipConfidence ?? ''] ?? 50 },
    // The research brief, its sources (one URL a line) and the model that wrote it (PHASE_CLAUDE_RESEARCH.md section 5).
    // Research answers on an n8n account sit behind the real-data fence (D65) like every other row here.
    { question_key: BRIEF_KEYS.brief, value: a.brief && scrubVendor(a.brief), quote: null, source_url: a.briefSources?.[0] ?? null, confidence: 70 },
    { question_key: BRIEF_KEYS.sources, value: a.briefSources?.length ? a.briefSources.join('\n') : undefined, quote: null, source_url: a.briefSources?.[0] ?? null, confidence: 70 },
    { question_key: BRIEF_KEYS.model, value: a.researchModel, quote: null, source_url: null, confidence: 70 },
  ].filter((x) => x.value);
  const rows = [
    ...answers.map((x) => ({ ...x, account_id: accountId, campaign_id: campaign.id })),
    // Internal only (spec 3.5): readable by admin, manager and campaigns (RLS); never in Ask, prompts or drafts.
    { question_key: INCUMBENT_VENDOR_KEY, value: item.vendor.name, quote: null, source_url: item.vendor.website ? `https://${item.vendor.website}` : null, confidence: CONFIDENCE[a.relationshipConfidence ?? ''] ?? 50, account_id: accountId, campaign_id: null },
  ].map((r) => ({ ...r, retrieved_at: now, status: 'active', author: 'automation', is_synthetic: false }));
  await must(db.from('research_answers').upsert(rows, { onConflict: 'account_id,campaign_id,question_key' }).select('id'), 'research answers');

  // Step 1: the Inbox draft, through the shared pipeline ---------------------------------------------------------
  const vendorTerms = [item.vendor.name, ...(item.vendor.website ? [item.vendor.website] : [])];
  const { data: proofs } = await db.from('proof_items').select('id, code').in('code', Object.values(VD_PROOF)).eq('status', 'active');
  const proofIds = new Map((proofs ?? []).map((p) => [p.code as string, p.id as string]));
  const angle = `Vendor displacement ${item.sequence.variant}`;
  const lint = item.sequence.lintIssues?.trim() || null;
  const step1 = await storeExternalDraft(db, {
    campaignId: campaign.id, accountId, personId, subject: item.sequence.email1.subject, body: item.sequence.email1.body, angle,
    claims: step1Claims(item, proofIds, signalId), authorKind: 'automation', authorUserId: null, cohortLabel: N8N_COHORT_LABEL,
    externalRef: ref1, externalNotes: lint ? `n8n lint: ${lint}` : null, blockOn: ['vendor_name'],
  });
  created.artifactIds.push(step1.artifactId);

  // Later steps: stored drafts, not in the Inbox until their step comes due (owner decision Q1) ---------------------
  const { data: owner } = campaign.owner_user_id ? await db.from('profiles').select('full_name').eq('user_id', campaign.owner_user_id).maybeSingle() : { data: null };
  const sign = footer(owner?.full_name ?? 'The Indexnine team');
  const later: { n8n: 'email2' | 'email3' | 'linkedin1' | 'linkedin2'; step: number; ref: string; kind: 'email' | 'linkedin_note'; subject: string | null; body: string }[] = [];
  if (item.sequence.email2) later.push({ n8n: 'email2', step: 3, ref: externalRef.email(key, 2), kind: 'email', subject: item.sequence.email2.subject, body: item.sequence.email2.body });
  if (item.sequence.email3) later.push({ n8n: 'email3', step: 5, ref: externalRef.email(key, 3), kind: 'email', subject: item.sequence.email3.subject, body: item.sequence.email3.body });
  if (item.sequence.linkedin1) later.push({ n8n: 'linkedin1', step: 2, ref: externalRef.linkedin(key, 1), kind: 'linkedin_note', subject: null, body: item.sequence.linkedin1 });
  if (item.sequence.linkedin2) later.push({ n8n: 'linkedin2', step: 4, ref: externalRef.linkedin(key, 2), kind: 'linkedin_note', subject: null, body: item.sequence.linkedin2 });
  for (const s of later) {
    const blocked = mentionsVendor(`${s.subject ?? ''}\n${s.body}`, vendorTerms);
    const art = await must(db.from('artifacts').insert({
      kind: s.kind, account_id: accountId, person_id: personId, campaign_id: campaign.id, sequence_step: s.step,
      cohort: `${campaign.breadcrumb} · step ${s.step} ${N8N_COHORT_LABEL}`, angle, author_kind: 'automation', status: blocked ? 'blocked' : 'draft', external_ref: s.ref,
      external_notes: blocked ? 'Blocked: names the incumbent vendor (internal only).' : null,
    }).select('id').single(), `${s.n8n} insert`);
    created.artifactIds.push(art.id);
    await must(db.from('artifact_versions').insert({ artifact_id: art.id, version: 1, subject: s.subject, body: s.kind === 'email' ? `${s.body.trim()}${sign}` : s.body.trim(), model: 'automation' }).select('id').single(), `${s.n8n} version`);
  }

  await db.from('events').insert({
    actor: 'automation', kind: 'n8n.sync.item', ref_table: 'artifacts', ref_id: step1.artifactId,
    data: { campaign_id: campaign.id, account_id: accountId, person_id: personId, signal_id: signalId, blocked: step1.blocked, later_artifact_ids: created.artifactIds.slice(1) },
  });
  return { sequenceKey: key, status: 'created', artifactId: step1.artifactId, ...(step1.blocked ? { reason: 'stored as blocked: names the incumbent vendor' } : {}) };
}

/** Undo what this item created, newest first, so a retry starts clean (supabase-js has no transactions). */
async function rollback(db: SupabaseClient, c: Created) {
  if (c.artifactIds.length) await db.from('artifacts').delete().in('id', c.artifactIds);
  if (c.signalId) await db.from('signals').delete().eq('id', c.signalId);
  if (c.personId) await db.from('people').delete().eq('id', c.personId);
  if (c.accountId) await db.from('accounts').delete().eq('id', c.accountId);
}

const keyOf = (raw: unknown) => (raw && typeof raw === 'object' && typeof (raw as { sequenceKey?: unknown }).sequenceKey === 'string' ? String((raw as { sequenceKey: string }).sequenceKey).trim().slice(0, 200) : '');

/** One result per item, in order. One bad item never fails the batch. */
export async function syncBatch(db: SupabaseClient, items: readonly unknown[]): Promise<SyncResult[]> {
  const campaign = await findVdCampaign(db);
  const results: SyncResult[] = [];
  for (const raw of items) {
    const parsed = syncItem.safeParse(raw);
    if (!parsed.success) { results.push({ sequenceKey: keyOf(raw), status: 'rejected', reason: `invalid fields: ${issuePaths(parsed.error)}` }); continue; }
    if (!campaign) { results.push({ sequenceKey: parsed.data.sequenceKey, status: 'rejected', reason: `campaign "${VD_CAMPAIGN_NAME}" is not set up (scripts/n8n/ensure-campaign.ts)` }); continue; }
    const created: Created = { artifactIds: [] };
    try {
      results.push(await syncOne(db, campaign, parsed.data, created));
    } catch (e) {
      await rollback(db, created).catch(() => undefined);
      const reason = e instanceof SyncError ? e.message : 'internal error';
      // Ids and our own messages only; never the payload or a database message that could echo values.
      console.error(`[n8n.sync] item rejected: ${reason}${e instanceof SyncError ? '' : ` (${(e as Error).name})`}`);
      results.push({ sequenceKey: parsed.data.sequenceKey, status: 'rejected', reason });
    }
  }
  return results;
}
