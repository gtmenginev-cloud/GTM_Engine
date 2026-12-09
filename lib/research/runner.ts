import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { geminiPaid, isRealAccount } from '@/lib/integrations/n8n/fence';
import { GeminiProvider } from '@/lib/providers/llm/gemini';
import type { LLMProvider } from '@/lib/providers/llm/types';
import type { Meter } from '@/lib/providers/meter';
import { FirecrawlProvider, pickTargetUrl, type Page } from '@/lib/providers/web/firecrawl';
import { SEARCH_LIMIT, STAGE2_SCRAPE_TOP } from './estimate';
import { extractAnswers, type GroundedAnswer, type SourceDoc } from './extract';
import { loadEffectiveRecipe } from './load';
import { evaluatePassRule } from './pass-rules';
import type { EffectiveRecipe, ResearchQuestion } from './schema';
import { runStage0, type LockFact } from './stage0';

/**
 * Research stage runner (RESEARCH_ENGINE.md "Stages: cheapest first, stop at first failure").
 * Stage 0 free checks → stage 1 cheap web → stage 2 full recipe. An account stops at its first failed stage,
 * so a stage-0 or stage-1 failure spends no stage-2 credits. Cached answers (not expired) are never re-researched.
 * Stage 3 (deep) is human-triggered from Claude through the MCP connector.
 */
export type RunResult = { status: 'passed' | 'stopped' | 'failed'; stageReached: number; reason: string | null; spent: { firecrawl: number; tokens: number } };
export type Providers = { llm: LLMProvider; web: Pick<FirecrawlProvider, 'map' | 'scrape' | 'search'> };

const LOW_CONFIDENCE = 60;

export async function runAccountResearch(
  db: SupabaseClient,
  args: { campaignId: string; accountId: string; maxStage?: 1 | 2; jobId?: string | null },
  providers?: Providers,
): Promise<RunResult> {
  const { campaignId, accountId, maxStage = 2 } = args;
  const meter: Meter = { db, campaignId, accountId, jobId: args.jobId ?? null };
  const { recipe } = await loadEffectiveRecipe(db, campaignId);

  const { data: acc, error } = await db.from('accounts')
    .select('id, name, domain, parent_account_id, industry, employees, region, country, revenue_usd, revenue_source_kind, revenue_source_url, technologies, lifecycle')
    .eq('id', accountId).single();
  if (error || !acc) throw new Error(`Account not found: ${accountId}`);

  const setStatus = async (status: string, stage: number, reason: string | null) => {
    await db.from('campaign_accounts').upsert({ campaign_id: campaignId, account_id: accountId, status, stage_reached: stage, stop_reason: reason }, { onConflict: 'campaign_id,account_id' });
  };
  await setStatus('researching', -1, null);
  const spent = { firecrawl: 0, tokens: 0 };
  const done = async (status: RunResult['status'], stage: number, reason: string | null): Promise<RunResult> => {
    await setStatus(status === 'stopped' ? 'stopped' : status, stage, reason);
    await db.from('events').insert({ actor: 'agent', kind: `research.${status}`, ref_table: 'accounts', ref_id: accountId, data: { campaign_id: campaignId, stage, reason, spent } });
    return { status, stageReached: stage, reason, spent };
  };

  // ---------------------------------------------------------------- stage 0 (free)
  const familyIds = [acc.id, acc.parent_account_id].filter(Boolean) as string[];
  const { data: children } = await db.from('accounts').select('id').eq('parent_account_id', acc.id);
  familyIds.push(...(children ?? []).map((c) => c.id));
  const [{ data: lockRows }, { data: sup }] = await Promise.all([
    db.from('account_locks').select('account_id, lock_type, held_by, until').in('account_id', familyIds),
    db.from('suppressions').select('reason, until').ilike('domain', acc.domain),
  ]);
  const locks: LockFact[] = (lockRows ?? []).map((l) => ({ lockType: l.lock_type, heldBy: l.held_by, until: l.until, viaFamily: l.account_id !== acc.id }));
  const activeSup = (sup ?? []).find((s) => !s.until || new Date(s.until) > new Date()) ?? null;
  const s0 = runStage0({
    account: { name: acc.name, domain: acc.domain, industry: acc.industry, employees: acc.employees, country: acc.country, region: acc.region, lifecycle: acc.lifecycle, revenueUsd: acc.revenue_usd, revenueSourceKind: acc.revenue_source_kind },
    locks, domainSuppressed: activeSup, overrides: recipe.overrides,
  });
  // Stage-0 questions answered from CRM fields.
  const stage0Qs = recipe.questions.filter((q) => q.stage === 0);
  if (stage0Qs.length) await saveAnswers(db, accountId, campaignId, stage0Qs.map((q) => crmAnswer(q, acc)), { credits: 0, tokens: 0 }, recipe);
  if (!s0.pass) return done('stopped', 0, s0.reasons.join('; '));
  if (maxStage < 1) return done('passed', 0, null);
  // Real-data fence (D65): stages 1 and 2 send page text about the account to Gemini; never for real n8n data on the free tier.
  if (!geminiPaid() && (await isRealAccount(db, accountId))) return done('stopped', 0, 'Real prospect data (n8n): not researched with the free-tier Gemini');

  const p: Providers = providers ?? { llm: new GeminiProvider(meter), web: new FirecrawlProvider(meter) };
  const company = { name: acc.name, domain: acc.domain };
  const crmDoc: SourceDoc = {
    url: `crm://accounts/${acc.id}`, kind: 'apollo', title: 'CRM and Apollo fields',
    text: `Technologies (Apollo): ${(acc.technologies ?? []).join(', ') || 'none listed'}\nIndustry: ${acc.industry ?? 'unknown'}\nEmployees: ${acc.employees ?? 'unknown'}\nRevenue: ${acc.revenue_usd ?? 'unknown'} (source: ${acc.revenue_source_kind ?? 'none'}${acc.revenue_source_url ? `, ${acc.revenue_source_url}` : ''})`,
  };

  let siteLinks: string[] | null = null;
  const scrapedPages = new Map<string, Page>();
  const scrape = async (url: string) => {
    if (scrapedPages.has(url)) return scrapedPages.get(url)!;
    const page = await p.web.scrape(url);
    spent.firecrawl += 1;
    scrapedPages.set(url, page);
    return page;
  };

  for (const stage of [1, 2] as const) {
    if (stage > maxStage) break;
    const all = recipe.questions.filter((q) => q.stage === stage);
    const cached = await cachedAnswers(db, accountId, all.map((q) => q.key));
    const todo = all.filter((q) => !cached.has(q.key));
    const sources: SourceDoc[] = [crmDoc];

    if (todo.length) {
      // Scrape targets (careers, about, blog...) found via one map of the domain.
      const targets = [...new Set(todo.flatMap((q) => q.sources.filter((s) => s.kind === 'firecrawl_scrape').map((s) => (s as { target: string }).target)))];
      if (targets.length) {
        if (!siteLinks) {
          siteLinks = await p.web.map(acc.domain);
          spent.firecrawl += 1;
        }
        for (const t of targets) {
          const url = pickTargetUrl(acc.domain, siteLinks, t);
          if (url) sources.push(pageDoc(await scrape(url)));
        }
      }
      // Searches: snippets are sources; in stage 2 the top results are also scraped.
      const queries = [...new Set(todo.flatMap((q) => q.sources.filter((s) => s.kind === 'firecrawl_search').map((s) => JSON.stringify(s))))].map((s) => JSON.parse(s) as { query_template: string; sources?: ('web' | 'news')[] });
      const hits: { url: string; title: string | null; snippet: string | null; date: string | null }[] = [];
      for (const q of queries) {
        const r = await p.web.search(q.query_template.replaceAll('{company}', acc.name).replaceAll('{domain}', acc.domain), { limit: SEARCH_LIMIT, sources: q.sources });
        spent.firecrawl += 2;
        hits.push(...r);
      }
      for (const h of hits) if (h.snippet) sources.push({ url: h.url, title: h.title, text: `${h.title ?? ''}\n${h.snippet}`, kind: 'search_snippet', date: h.date });
      if (stage === 2) {
        const top = [...new Set(hits.map((h) => h.url))].filter((u) => !scrapedPages.has(u)).slice(0, STAGE2_SCRAPE_TOP);
        for (const u of top) {
          try {
            sources.push(pageDoc(await scrape(u)));
          } catch (e) {
            await db.from('events').insert({ actor: 'agent', kind: 'research.scrape_failed', ref_table: 'accounts', ref_id: accountId, data: { url: u, error: (e as Error).message } });
          }
        }
      }

      const ex = await extractAnswers(p.llm, company, todo, sources);
      spent.tokens += (ex.usage?.inputTokens ?? 0) + (ex.usage?.outputTokens ?? 0);
      const perQ = { credits: Math.round((spent.firecrawl / Math.max(1, todo.length)) * 100) / 100, tokens: Math.round(((ex.usage?.inputTokens ?? 0) + (ex.usage?.outputTokens ?? 0)) / Math.max(1, todo.length)) };
      await saveAnswers(db, accountId, campaignId, ex.answers, perQ, recipe);
      if (ex.signals.length) {
        await db.from('signals').insert(ex.signals.map((s) => {
          const at = s.date && !Number.isNaN(Date.parse(s.date)) ? new Date(s.date) : new Date();
          return { account_id: accountId, kind: s.kind, summary: s.summary, source_url: s.source_url, confidence: 70, detected_at: at.toISOString(), expires_at: new Date(at.getTime() + recipe.overrides.signal_max_age_days * 864e5).toISOString(), status: 'active' };
        }));
        await db.from('events').insert(ex.signals.map(() => ({ actor: 'agent', kind: 'kpi.signal', ref_table: 'accounts', ref_id: accountId, data: { campaign_id: campaignId } })));
      }
      for (const a of ex.answers) cached.set(a.key, { value: a.value });
    }

    // Pass rules for this stage (cached or fresh).
    for (const q of all) {
      const r = evaluatePassRule(q, cached.get(q.key)?.value ?? null);
      if (!r.pass) return done(stage === 1 ? 'stopped' : 'failed', stage, `${q.question} ${r.reason}`);
    }
  }
  return done('passed', maxStage, null);
}

function pageDoc(p: Page): SourceDoc {
  return { url: p.url, title: p.title, text: p.markdown, kind: 'page' };
}

function crmAnswer(q: ResearchQuestion, acc: { id: string; industry: string | null; revenue_usd: number | null; revenue_source_url: string | null }): GroundedAnswer {
  const f = q.sources.find((s) => s.kind === 'crm_field') as { field: string } | undefined;
  if (q.key === 'regulated_industry' || f?.field === 'industry') {
    const reg = /fintech|health|credit union|bank|insur/i.test(acc.industry ?? '');
    return { key: q.key, value: q.answer_type === 'boolean' ? String(reg) : acc.industry ?? 'Unknown', quote: `Industry: ${acc.industry ?? 'unknown'}`, source_url: `crm://accounts/${acc.id}`, confidence: acc.industry ? 90 : 0, grounding: 'verified' };
  }
  return { key: q.key, value: 'Unknown', quote: null, source_url: null, confidence: 0, grounding: 'unknown' };
}

async function cachedAnswers(db: SupabaseClient, accountId: string, keys: string[]) {
  const m = new Map<string, { value: string | null }>();
  if (!keys.length) return m;
  const { data } = await db.from('research_answers').select('question_key, value, expires_at, overridden_by, status').eq('account_id', accountId).in('question_key', keys);
  for (const r of data ?? []) {
    const fresh = r.overridden_by || (r.status === 'active' && r.expires_at && new Date(r.expires_at) > new Date());
    if (fresh && r.value && r.value !== 'Unknown') m.set(r.question_key, { value: r.value });
  }
  return m;
}

async function saveAnswers(db: SupabaseClient, accountId: string, campaignId: string, answers: GroundedAnswer[], cost: { credits: number; tokens: number }, recipe: EffectiveRecipe) {
  const now = Date.now();
  const rows = answers.map((a) => {
    const q = recipe.questions.find((x) => x.key === a.key)!;
    return {
      account_id: accountId, campaign_id: campaignId, question_key: a.key, value: a.value, quote: a.quote, source_url: a.source_url, confidence: a.confidence,
      retrieved_at: new Date(now).toISOString(), expires_at: new Date(now + q.ttl_days * 864e5).toISOString(),
      status: a.confidence < LOW_CONFIDENCE && a.value !== 'Unknown' ? 'draft' : 'active',
      cost: { firecrawl_credits: cost.credits, tokens: cost.tokens, grounding: a.grounding }, author: 'agent', overridden_by: null, overridden_at: null, reviewed_by: null,
    };
  });
  // Never overwrite a human override.
  const { data: overridden } = await db.from('research_answers').select('question_key').eq('account_id', accountId).eq('campaign_id', campaignId).not('overridden_by', 'is', null);
  const skip = new Set((overridden ?? []).map((r) => r.question_key));
  const keep = rows.filter((r) => !skip.has(r.question_key));
  if (!keep.length) return;
  const { error } = await db.from('research_answers').upsert(keep, { onConflict: 'account_id,campaign_id,question_key' });
  if (error) throw new Error(`research_answers write failed: ${error.message}`);
}
