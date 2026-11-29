import { APOLLO, FIRECRAWL, geminiUsd } from '@/lib/budget/prices';
import type { EffectiveRecipe, ResearchQuestion } from './schema';

/** Pages scraped from search results per stage-2 run. */
export const STAGE2_SCRAPE_TOP = 2;
export const SEARCH_LIMIT = 5;
const PAGE_TOKENS = 1600; // MAX_PAGE_CHARS / 4, rounded up

export type StagePlan = { stage: 0 | 1 | 2; questions: string[]; firecrawlCredits: number; apolloCredits: number; pages: number; llmCalls: number; inputTokens: number };

function plan(stage: 0 | 1 | 2, qs: ResearchQuestion[], needMap: boolean): StagePlan {
  const targets = new Set<string>();
  const searches = new Set<string>();
  for (const q of qs) for (const s of q.sources) {
    if (s.kind === 'firecrawl_scrape') targets.add(s.target);
    if (s.kind === 'firecrawl_search') searches.add(s.query_template);
  }
  const searchCredits = searches.size * Math.ceil(SEARCH_LIMIT / 10) * FIRECRAWL.searchPer10Results;
  const scraped = targets.size + (stage === 2 && searches.size ? STAGE2_SCRAPE_TOP : 0);
  const fc = (needMap && targets.size ? FIRECRAWL.map : 0) + scraped * FIRECRAWL.scrapePerPage + searchCredits;
  const llm = stage > 0 && qs.length ? 1 : 0;
  return { stage, questions: qs.map((q) => q.key), firecrawlCredits: fc, apolloCredits: qs.reduce((s, q) => s + (q.est_credits.apollo ?? 0), 0), pages: scraped, llmCalls: llm, inputTokens: llm ? 1200 + scraped * PAGE_TOKENS + searches.size * 400 : 0 };
}

/** Cost estimate before a run (RESEARCH_ENGINE.md: accounts, stages, credits, tokens, budget left). */
export function estimateRun(recipe: EffectiveRecipe, accounts: number, maxStage: 1 | 2 = 2, model = 'gemini-3.5-flash-lite') {
  const by = (s: number) => recipe.questions.filter((q) => q.stage === s);
  const stages = [plan(0, by(0), false), plan(1, by(1), true), ...(maxStage === 2 ? [plan(2, by(2), by(1).every((q) => !q.sources.some((s) => s.kind === 'firecrawl_scrape')))] : [])];
  const perAccount = {
    firecrawl: stages.reduce((s, p) => s + p.firecrawlCredits, 0),
    apollo: stages.reduce((s, p) => s + p.apolloCredits, 0) * APOLLO.personEnrichEmail,
    inputTokens: stages.reduce((s, p) => s + p.inputTokens, 0),
    llmCalls: stages.reduce((s, p) => s + p.llmCalls, 0),
  };
  const outputTokens = perAccount.llmCalls * 600;
  return {
    accounts,
    stages,
    perAccount,
    /** Upper bound: every account reaches the last stage. Accounts that stop early spend less. */
    maxTotal: {
      firecrawl: perAccount.firecrawl * accounts,
      apollo: perAccount.apollo * accounts,
      tokens: (perAccount.inputTokens + outputTokens) * accounts,
      geminiUsd: geminiUsd(model, perAccount.inputTokens * accounts, outputTokens * accounts),
    },
  };
}
