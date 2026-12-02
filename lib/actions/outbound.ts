'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { enqueue } from '@/lib/jobs/queue';
import { drainJobs } from '@/lib/jobs/worker';
import { ApolloProvider } from '@/lib/providers/people/apollo';
import { MissingKeyError } from '@/lib/providers/meter';
import { estimateRun } from '@/lib/research/estimate';
import { loadEffectiveRecipe, loadRecipeLevels, loadCampaignChain } from '@/lib/research/load';
import { mergeRecipes } from '@/lib/research/recipe';
import { questionOverrideSchema, recipeOverridesSchema } from '@/lib/research/schema';
import { activeLocks, lockReason } from '@/lib/research/stage0';
import { getMonthlySpend } from '@/lib/budget/summary';

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

// ---------------------------------------------------------------- campaigns
const newCampaign = z.object({
  offerId: z.string().uuid(),
  parentId: z.string().uuid().nullable(),
  name: z.string().min(2).max(120),
  region: z.string().max(40).nullable(),
  creditBudget: z.number().int().min(0).max(100000),
  brief: z.string().max(4000).nullable(),
});

export async function createCampaign(input: z.input<typeof newCampaign>): Promise<Result<{ id: string }>> {
  try {
    const user = await requireRole(can.operate);
    const v = newCampaign.parse(input);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('campaigns')
      .insert({ offer_id: v.offerId, parent_campaign_id: v.parentId, name: v.name, region: v.region, credit_budget: v.creditBudget, brief: v.brief, owner_user_id: user.id, status: 'draft' })
      .select('id')
      .single();
    if (error) throw new Error(error.message);
    await supabase.from('research_recipes').insert({ level: v.parentId ? 'subcampaign' : 'campaign', ref_id: data.id, questions: [], overrides: {} });
    // Campaign credit budget is enforced by budget.check through the budgets table (admin-only writes, so service role here).
    await createAdminClient().from('budgets').insert({ scope: 'campaign', provider: 'firecrawl', campaign_id: data.id, limit_units: v.creditBudget, hard_cap_units: v.creditBudget });
    await supabase.rpc('log_event', { p_kind: 'campaign.created', p_ref_table: 'campaigns', p_ref_id: data.id, p_data: { name: v.name } });
    revalidatePath('/outbound/campaigns');
    return { ok: true, id: data.id };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- recipe editor
const saveRecipeInput = z.object({
  campaignId: z.string().uuid(),
  questions: z.array(questionOverrideSchema),
  overrides: recipeOverridesSchema,
});

/** Saves the campaign's own recipe level (campaign or sub-campaign). Validates the merged result before writing. */
export async function saveRecipeLevel(input: z.input<typeof saveRecipeInput>): Promise<Result> {
  try {
    await requireRole(can.operate);
    const v = saveRecipeInput.parse(input);
    const supabase = await createClient();
    const chain = await loadCampaignChain(supabase, v.campaignId);
    const levels = await loadRecipeLevels(supabase, chain);
    const own = levels.ownLevel === 'subcampaign' ? levels.sub : levels.campaign;
    // Validate the merge with the new level in place (throws with the question key).
    mergeRecipes([
      levels.offer ? { level: 'offer', questions: levels.offer.questions, overrides: levels.offer.overrides } : null,
      levels.ownLevel === 'subcampaign' && levels.campaign ? { level: 'campaign', questions: levels.campaign.questions, overrides: levels.campaign.overrides } : null,
      { level: levels.ownLevel, questions: v.questions, overrides: v.overrides },
    ]);
    const row = { level: levels.ownLevel, ref_id: v.campaignId, questions: v.questions, overrides: v.overrides };
    const { error } = own ? await supabase.from('research_recipes').update(row).eq('id', own.id) : await supabase.from('research_recipes').insert(row);
    if (error) throw new Error(error.message);
    await supabase.rpc('log_event', { p_kind: 'recipe.saved', p_ref_table: 'campaigns', p_ref_id: v.campaignId, p_data: { level: levels.ownLevel, questions: v.questions.length } });
    revalidatePath(`/outbound/${v.campaignId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- run research
export type EstimateView = {
  accounts: number;
  stages: { stage: number; questions: string[]; firecrawlCredits: number; pages: number; llmCalls: number }[];
  perAccountFirecrawl: number;
  maxFirecrawl: number;
  maxTokens: number;
  maxGeminiUsd: number;
  /** Admin only. */
  budgetLeft: { firecrawl: number; gemini: number } | null;
  missingKeys: string[];
};

async function pendingAccounts(campaignId: string, onlyNew: boolean) {
  const supabase = await createClient();
  let q = supabase.from('campaign_accounts').select('account_id, status').eq('campaign_id', campaignId);
  if (onlyNew) q = q.in('status', ['queued', 'failed']);
  const { data } = await q;
  return (data ?? []).map((r) => r.account_id as string);
}

export async function estimateResearch(campaignId: string, opts: { onlyNew: boolean; accountIds?: string[] }): Promise<Result<{ estimate: EstimateView }>> {
  try {
    const user = await requireRole(can.operate);
    const supabase = await createClient();
    const { recipe } = await loadEffectiveRecipe(supabase, campaignId);
    const ids = opts.accountIds?.length ? opts.accountIds : await pendingAccounts(campaignId, opts.onlyNew);
    const e = estimateRun(recipe, ids.length);
    let budgetLeft: EstimateView['budgetLeft'] = null;
    if (can.seeCosts(user.roles)) {
      const s = await getMonthlySpend();
      budgetLeft = { firecrawl: s.firecrawlLimit - s.firecrawlUsed, gemini: Math.round((s.geminiLimitUsd - s.geminiUsd) * 100) / 100 };
    }
    return {
      ok: true,
      estimate: {
        accounts: ids.length,
        stages: e.stages.map((s) => ({ stage: s.stage, questions: s.questions, firecrawlCredits: s.firecrawlCredits, pages: s.pages, llmCalls: s.llmCalls })),
        perAccountFirecrawl: e.perAccount.firecrawl,
        maxFirecrawl: e.maxTotal.firecrawl,
        maxTokens: e.maxTotal.tokens,
        maxGeminiUsd: Math.round(e.maxTotal.geminiUsd * 1000) / 1000,
        budgetLeft,
        missingKeys: ['GEMINI_API_KEY', 'FIRECRAWL_API_KEY'].filter((k) => !process.env[k]),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

/** Enqueues one research job per account (idempotent per account and day), then drains jobs after the response. */
export async function startResearch(campaignId: string, opts: { onlyNew: boolean; accountIds?: string[]; maxStage?: 1 | 2 }): Promise<Result<{ queued: number }>> {
  try {
    const user = await requireRole(can.operate);
    const missing = ['GEMINI_API_KEY', 'FIRECRAWL_API_KEY'].filter((k) => !process.env[k]);
    if (missing.length) throw new MissingKeyError(missing.join(' and '));
    const ids = opts.accountIds?.length ? opts.accountIds : await pendingAccounts(campaignId, opts.onlyNew);
    const admin = createAdminClient();
    const day = new Date().toISOString().slice(0, 10);
    let queued = 0;
    for (const accountId of ids) {
      const r = await enqueue(admin, 'research.account', { campaignId, accountId, maxStage: opts.maxStage ?? 2 }, `research:${campaignId}:${accountId}:${day}:${Date.now()}`, { createdBy: user.id });
      if (!r.duplicate) queued++;
      await admin.from('campaign_accounts').update({ status: 'queued', stop_reason: null }).eq('campaign_id', campaignId).eq('account_id', accountId);
    }
    await admin.from('events').insert({ actor: user.id, kind: 'research.run_started', ref_table: 'campaigns', ref_id: campaignId, data: { accounts: ids.length } });
    // Start draining now instead of waiting for the scheduled worker (D31).
    after(async () => {
      await drainJobs(createAdminClient(), { deadlineMs: 50_000 });
    });
    revalidatePath(`/outbound/${campaignId}`);
    return { ok: true, queued };
  } catch (e) {
    return fail(e);
  }
}

/** Drains the queue once (the "Refresh" button and local development without a scheduler). */
export async function kickWorker(): Promise<Result<{ done: number; failed: number }>> {
  try {
    await requireRole(can.operate);
    const s = await drainJobs(createAdminClient(), { deadlineMs: 45_000 });
    return { ok: true, done: s.done, failed: s.failed };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- cell override and review
const overrideInput = z.object({
  answerId: z.string().uuid().nullable(),
  accountId: z.string().uuid(),
  campaignId: z.string().uuid(),
  questionKey: z.string(),
  value: z.string().min(1).max(500),
  sourceUrl: z.string().url().nullable(),
  note: z.string().max(500).nullable(),
});

/** A human correction. Saved with the user, shown as overridden, never overwritten by the agent. */
export async function overrideAnswer(input: z.input<typeof overrideInput>): Promise<Result> {
  try {
    const user = await requireRole(can.operate);
    const v = overrideInput.parse(input);
    const supabase = await createClient();
    const row = {
      account_id: v.accountId, campaign_id: v.campaignId, question_key: v.questionKey, value: v.value,
      quote: v.note ? `Human note: ${v.note}` : null, source_url: v.sourceUrl, confidence: 100, status: 'active',
      author: 'user', overridden_by: user.id, overridden_at: new Date().toISOString(), reviewed_by: user.id,
      retrieved_at: new Date().toISOString(), expires_at: new Date(Date.now() + 365 * 864e5).toISOString(),
    };
    const { error } = await supabase.from('research_answers').upsert(row, { onConflict: 'account_id,campaign_id,question_key' });
    if (error) throw new Error(error.message);
    await supabase.rpc('log_event', { p_kind: 'research.overridden', p_ref_table: 'accounts', p_ref_id: v.accountId, p_data: { question_key: v.questionKey, value: v.value, campaign_id: v.campaignId } });
    revalidatePath(`/outbound/${v.campaignId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Accepts a low-confidence answer as reviewed (Gate 3: "no low-confidence answer unreviewed"). */
export async function markReviewed(answerId: string, campaignId: string): Promise<Result> {
  try {
    const user = await requireRole(can.operate);
    const supabase = await createClient();
    const { error } = await supabase.from('research_answers').update({ reviewed_by: user.id, status: 'active' }).eq('id', answerId);
    if (error) throw new Error(error.message);
    await supabase.rpc('log_event', { p_kind: 'research.reviewed', p_ref_table: 'research_answers', p_ref_id: answerId, p_data: {} });
    revalidatePath(`/outbound/${campaignId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------- add accounts
export async function addCrmAccounts(campaignId: string, accountIds: string[]): Promise<Result<{ added: number }>> {
  try {
    await requireRole(can.operate);
    const supabase = await createClient();
    const rows = accountIds.map((account_id) => ({ campaign_id: campaignId, account_id, status: 'queued', stage_reached: -1 }));
    const { error, data } = await supabase.from('campaign_accounts').upsert(rows, { onConflict: 'campaign_id,account_id', ignoreDuplicates: true }).select('id');
    if (error) throw new Error(error.message);
    revalidatePath(`/outbound/${campaignId}`);
    return { ok: true, added: data?.length ?? 0 };
  } catch (e) {
    return fail(e);
  }
}

export type ProspectCompany = { apolloId: string; name: string; domain: string | null; blocked: string | null; inCrm: boolean };

/** Apollo company search: 1 credit per page (shown in the UI before searching). Flags clients, partner locks and DNC. */
export async function searchApolloCompanies(input: { name?: string; locations?: string[]; employeeRanges?: string[]; page?: number }): Promise<Result<{ total: number; companies: ProspectCompany[] }>> {
  try {
    await requireRole(can.operate);
    const apollo = new ApolloProvider({ db: createAdminClient() });
    const r = await apollo.searchOrganizations({ name: input.name || undefined, locations: input.locations, employeeRanges: input.employeeRanges, page: input.page ?? 1, perPage: 25 });
    const domains = r.organizations.map((o) => o.primaryDomain).filter(Boolean) as string[];
    const supabase = await createClient();
    const [{ data: accs }, { data: sups }] = await Promise.all([
      supabase.from('accounts').select('id, domain, lifecycle, account_locks(lock_type, held_by, until)').in('domain', domains.length ? domains : ['-']),
      supabase.from('suppressions').select('domain, reason').in('domain', domains.length ? domains : ['-']),
    ]);
    const companies = r.organizations.map<ProspectCompany>((o) => {
      const a = (accs ?? []).find((x) => x.domain === o.primaryDomain);
      const locks = ([] as { lock_type: string; held_by: string | null; until: string | null }[]).concat((a?.account_locks ?? []) as never).map((l) => ({ lockType: l.lock_type, heldBy: l.held_by, until: l.until, viaFamily: false }));
      const lock = activeLocks(locks)[0];
      const sup = (sups ?? []).find((s) => s.domain === o.primaryDomain);
      const blocked = lock ? lockReason(lock) : sup ? `Do not contact (${sup.reason})` : a?.lifecycle === 'Current client' ? 'Active client' : a?.lifecycle === 'Excluded' ? 'Excluded' : null;
      return { apolloId: o.id, name: o.name, domain: o.primaryDomain, blocked, inCrm: Boolean(a) };
    });
    return { ok: true, total: r.total, companies };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Adds Apollo companies as accounts and to the campaign. Enriches each new company (1 credit) so stage 0 has
 * headcount, industry and technologies. Apollo revenue is stored as revenue_source_kind = 'apollo', which never
 * passes Gate 1 on its own. Blocked companies are skipped with their reason.
 */
export async function addApolloCompanies(campaignId: string, companies: { apolloId: string; name: string; domain: string }[]): Promise<Result<{ added: number; skipped: { name: string; reason: string }[] }>> {
  try {
    const user = await requireRole(can.operate);
    const admin = createAdminClient();
    const apollo = new ApolloProvider({ db: admin, campaignId });
    const skipped: { name: string; reason: string }[] = [];
    let added = 0;
    for (const c of companies) {
      const { data: existing } = await admin.from('accounts').select('id, lifecycle, account_locks(lock_type, held_by, until)').eq('domain', c.domain).maybeSingle();
      let accountId = existing?.id as string | undefined;
      if (existing) {
        const lock = activeLocks(([] as { lock_type: string; held_by: string | null; until: string | null }[]).concat((existing.account_locks ?? []) as never).map((l) => ({ lockType: l.lock_type, heldBy: l.held_by, until: l.until, viaFamily: false })))[0];
        if (lock) { skipped.push({ name: c.name, reason: lockReason(lock) }); continue; }
      } else {
        const org = await apollo.enrichOrganization(c.domain);
        const us = /united states/i.test(org?.country ?? '');
        const { data, error } = await admin.from('accounts').insert({
          name: org?.name ?? c.name, domain: c.domain, industry: org?.industry ?? null, employees: org?.employees ?? null,
          region: us ? 'US' : org?.country ?? null, country: org?.country ?? null, revenue_usd: org?.annualRevenue ?? null,
          revenue_source_kind: org?.annualRevenue ? 'apollo' : null, technologies: org?.technologies ?? [], source: 'apollo', apollo_org_id: c.apolloId,
          lifecycle: 'Target', is_synthetic: false,
        }).select('id').single();
        if (error) { skipped.push({ name: c.name, reason: error.message }); continue; }
        accountId = data.id;
      }
      await admin.from('campaign_accounts').upsert({ campaign_id: campaignId, account_id: accountId!, status: 'queued', stage_reached: -1 }, { onConflict: 'campaign_id,account_id', ignoreDuplicates: true });
      added++;
    }
    await admin.from('events').insert({ actor: user.id, kind: 'campaign.accounts_added', ref_table: 'campaigns', ref_id: campaignId, data: { added, skipped: skipped.length, source: 'apollo' } });
    revalidatePath(`/outbound/${campaignId}`);
    return { ok: true, added, skipped };
  } catch (e) {
    return fail(e);
  }
}
