/**
 * MOCK: fixture providers for tests and evals. They behave like the real clients (budget check before,
 * spend_ledger row after, same credit costs) but read pages from fixtures instead of the network.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { z } from 'zod';
import { checkBudget, recordSpend } from '../../lib/budget/check';
import type { GenerateJsonArgs, LLMProvider, LLMUsage } from '../../lib/providers/llm/types';
import type { Page, SearchHit } from '../../lib/providers/web/firecrawl';
import type { Meter } from '../../lib/providers/meter';

export type SiteFixture = { links: string[]; pages: Record<string, string>; search?: Record<string, SearchHit[]> };

export class FixtureWeb {
  calls: { kind: string; arg: string }[] = [];
  constructor(private meter: Meter, private sites: Record<string, SiteFixture>) {}
  private site(domainOrUrl: string) {
    const host = domainOrUrl.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
    return this.sites[host] ?? { links: [], pages: {} };
  }
  async map(domain: string) {
    await checkBudget(this.meter.db, 'firecrawl', 1, this.meter);
    this.calls.push({ kind: 'map', arg: domain });
    await recordSpend(this.meter.db, 'firecrawl', 1, 0, `MOCK map ${domain}`, this.meter);
    return this.site(domain).links;
  }
  async scrape(url: string): Promise<Page> {
    await checkBudget(this.meter.db, 'firecrawl', 1, this.meter);
    this.calls.push({ kind: 'scrape', arg: url });
    await recordSpend(this.meter.db, 'firecrawl', 1, 0, `MOCK scrape ${url}`, this.meter);
    const md = this.site(url).pages[url];
    if (md === undefined) throw new Error(`404 ${url}`);
    return { url, title: null, markdown: md };
  }
  async search(query: string): Promise<SearchHit[]> {
    await checkBudget(this.meter.db, 'firecrawl', 2, this.meter);
    this.calls.push({ kind: 'search', arg: query });
    await recordSpend(this.meter.db, 'firecrawl', 2, 0, `MOCK search ${query}`, this.meter);
    for (const s of Object.values(this.sites)) for (const [k, v] of Object.entries(s.search ?? {})) if (query.includes(k)) return v;
    return [];
  }
}

/** Fixture LLM: returns a canned JSON per prompt match, validated by the caller's schema like the real one. */
export class FixtureLLM implements LLMProvider {
  prompts: string[] = [];
  constructor(private respond: (prompt: string) => unknown) {}
  async generateJson<T extends z.ZodType>(args: GenerateJsonArgs<T>): Promise<{ data: z.infer<T>; usage: LLMUsage }> {
    this.prompts.push(args.prompt);
    const data = args.schema.parse(this.respond(args.prompt));
    return { data, usage: { model: 'MOCK', inputTokens: Math.ceil(args.prompt.length / 4), outputTokens: 200, estUsd: 0, attempts: 1 } };
  }
}

export type Db = SupabaseClient;
