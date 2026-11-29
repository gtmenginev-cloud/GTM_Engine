import 'server-only';
import Firecrawl from '@mendable/firecrawl-js';
import { checkBudget, recordSpend } from '@/lib/budget/check';
import { FIRECRAWL } from '@/lib/budget/prices';
import { MissingKeyError, type Meter } from '../meter';

/**
 * Firecrawl v2 client (SDK @mendable/firecrawl-js, types read from the installed package).
 * Markdown only; the JSON extraction add-on (+4 credits a page) is never used (DECISIONS D7).
 */
export type Page = { url: string; title: string | null; markdown: string };
export type SearchHit = { url: string; title: string | null; snippet: string | null; date: string | null; source: 'web' | 'news' };

/** Characters per page sent to the model (token discipline). */
export const MAX_PAGE_CHARS = 6000;

export function trimMarkdown(md: string, max = MAX_PAGE_CHARS): string {
  const cleaned = md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, '$1') // links -> text
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return cleaned.length > max ? `${cleaned.slice(0, max)}\n[truncated]` : cleaned;
}

export class FirecrawlProvider {
  private fc: Firecrawl;
  constructor(private meter: Meter) {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    if (!apiKey) throw new MissingKeyError('FIRECRAWL_API_KEY');
    this.fc = new Firecrawl({ apiKey });
  }

  /** Map a domain's URLs (1 credit). Optional search term ranks results. */
  async map(domain: string, search?: string, limit = 50): Promise<string[]> {
    await checkBudget(this.meter.db, 'firecrawl', FIRECRAWL.map, this.meter);
    const res = await this.fc.map(`https://${domain}`, { search, limit, sitemap: 'include', ignoreQueryParameters: true });
    await recordSpend(this.meter.db, 'firecrawl', FIRECRAWL.map, FIRECRAWL.map * FIRECRAWL.usdPerCredit, `map ${domain}${search ? ` "${search}"` : ''}`, this.meter);
    return (res.links ?? []).map((l) => l.url).filter(Boolean);
  }

  /** Scrape one page as main-content markdown (1 credit). */
  async scrape(url: string): Promise<Page> {
    await checkBudget(this.meter.db, 'firecrawl', FIRECRAWL.scrapePerPage, this.meter);
    const doc = await this.fc.scrape(url, { formats: ['markdown'], onlyMainContent: true, blockAds: true, removeBase64Images: true, timeout: 30000 });
    const credits = Number(doc.metadata?.creditsUsed ?? FIRECRAWL.scrapePerPage);
    await recordSpend(this.meter.db, 'firecrawl', credits, credits * FIRECRAWL.usdPerCredit, `scrape ${url}`, this.meter);
    return { url: doc.metadata?.sourceURL ?? url, title: doc.metadata?.title ?? null, markdown: trimMarkdown(doc.markdown ?? '') };
  }

  /** Web or news search without scraping (2 credits per 10 results). */
  async search(query: string, opts: { limit?: number; sources?: ('web' | 'news')[] } = {}): Promise<SearchHit[]> {
    const limit = opts.limit ?? 5;
    const est = Math.ceil(limit / 10) * FIRECRAWL.searchPer10Results;
    await checkBudget(this.meter.db, 'firecrawl', est, this.meter);
    const res = await this.fc.search(query, { limit, sources: opts.sources ?? ['web'], ignoreInvalidURLs: true });
    await recordSpend(this.meter.db, 'firecrawl', est, est * FIRECRAWL.usdPerCredit, `search "${query}"`, this.meter);
    const hits: SearchHit[] = [];
    for (const r of res.web ?? []) {
      const w = r as { url?: string; title?: string; description?: string; metadata?: { sourceURL?: string; title?: string } };
      const url = w.url ?? w.metadata?.sourceURL;
      if (url) hits.push({ url, title: w.title ?? w.metadata?.title ?? null, snippet: w.description ?? null, date: null, source: 'web' });
    }
    for (const r of res.news ?? []) {
      const n = r as { url?: string; title?: string; snippet?: string; date?: string };
      if (n.url) hits.push({ url: n.url, title: n.title ?? null, snippet: n.snippet ?? null, date: n.date ?? null, source: 'news' });
    }
    return hits;
  }
}

/** Picks the best URL for a scrape target from a domain map. Pure, unit-tested. */
export function pickTargetUrl(domain: string, links: string[], target: string): string | null {
  const patterns: Record<string, RegExp[]> = {
    careers_page: [/\/careers?\/?$/i, /\/jobs\/?$/i, /careers|jobs|join-us|work-with-us/i],
    about_page: [/\/about(-us)?\/?$/i, /about|company|who-we-are/i],
    engineering_blog: [/engineering|tech-blog|\/blog\/?$/i, /blog/i],
    press_page: [/\/(press|news|newsroom)\/?$/i, /press|news/i],
    case_studies: [/case-stud|customers|success/i],
    homepage: [],
  };
  if (target === 'homepage') return `https://${domain}`;
  const own = links.filter((l) => {
    try {
      return new URL(l).hostname.replace(/^www\./, '').endsWith(domain.replace(/^www\./, ''));
    } catch {
      return false;
    }
  });
  for (const re of patterns[target] ?? []) {
    const hit = own.filter((l) => re.test(new URL(l).pathname)).sort((a, b) => a.length - b.length)[0];
    if (hit) return hit;
  }
  return null;
}
