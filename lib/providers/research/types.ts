/** What research knows about a company. Column names follow DATA_MODEL.md "Grounding rule". */
export type ResearchKind = 'client' | 'job' | 'news' | 'tech';

export type ResearchItem = {
  id: string;
  organization_id: string;
  kind: ResearchKind;
  title: string;
  detail: string | null;
  source_url: string | null;
  /** 0 to 100. */
  confidence: number;
  fetched_at: string;
  /** When the source says it happened (jobs and news), if it says so. */
  published_at: string | null;
  gate_status: 'pass' | 'flagged';
  gate_reason: string | null;
};

export type CompanyResearch = { organization_id: string; ran_at: string | null; items: ResearchItem[] };

export interface ResearchProvider {
  readonly mode: 'mock' | 'live';
  /** Stored facts. Never runs research. `ran_at` is null when the company was never researched. */
  getCompanyResearch(organizationId: string): Promise<CompanyResearch>;
  /** Runs the recipe for one company. Costs credits when live. */
  runResearch(organizationId: string): Promise<CompanyResearch>;
  /** Newest passing jobs and news across researched companies. */
  latestSignals(opts: { limit: number; maxAgeDays: number }): Promise<ResearchItem[]>;
}

/** Firecrawl credits for a stage 1 and 2 run of one account (RESEARCH_ENGINE.md: 1 to 3, then 6 to 9). */
export const RESEARCH_ESTIMATE = { minCredits: 7, maxCredits: 12 } as const;
