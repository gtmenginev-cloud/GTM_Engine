import 'server-only';
import { COMPANIES } from '../apollo/fixtures/companies';
import { daysAgo } from '../apollo/fixtures/ids';
import { jobsFor, newsFor } from '../apollo/fixtures/signals';
import { gateResearchItem } from './gate';
import type { CompanyResearch, ResearchItem, ResearchKind, ResearchProvider } from './types';

/**
 * MOCK: research results for the fictional companies. No page is scraped and no model is called. Jobs and news reuse the Apollo
 * fixtures; likely clients are invented names. Source links use .example and do not open.
 */
const CLIENTS: Record<number, [name: string, detail: string, confidence: number, quoteFound: boolean][]> = {
  1: [['Pellamere County Schools', 'Case study: contract intake for 40 sites', 91, true], ['Ostwick Energy', 'Logo on the customer page, no story', 58, true]],
  3: [['Northfen Water Authority', 'Press release on a three-year rollout', 88, true], ['Tarnhollow Electric', 'Named in a webinar description', 74, true]],
  4: [['Marshgate Community Bank', 'Settlement contract announced by both sides', 94, true], ['Fallowmere Savings', 'Mentioned in a job post', 71, true]],
  5: [['Bexhollow Credit Union', 'Case study on faster loan decisions', 86, true]],
  6: [['Quarrystone Bakeries', 'Borrower story on the blog', 79, true], ['Emberlyn Auto Parts', 'The cited page no longer names this company', 40, false]],
  7: [['Riverwick Apartments', 'Testimonial on the home page', 83, true]],
  8: [['Sandlark Property Group', 'Case study on inspections', 87, true]],
  10: [['Millhaven Foods', 'Named in a carrier award notice', 85, true], ['Corbeck Building Supply', 'Review site mention only', 47, true]],
  11: [['Juniper Row Apparel', 'Returns partnership announcement', 90, true]],
  13: [['Eastmarch Employers Health Plan', 'Network directory listing', 82, true]],
  15: [['Larchfield Hospital Group', 'Press release on lab services', 93, true], ['Whitcombe Clinics', 'Slide in a public deck', 66, true]],
};
/** Companies researched before today. The others start empty so "Run research" has something to do. */
const RESEARCHED: Record<number, number> = { 1: 2, 4: 1, 6: 5, 8: 3, 10: 1, 13: 2, 15: 6, 3: 4 };

const numberOf = (organizationId: string) => COMPANIES.findIndex((c) => c.id === organizationId) + 1;

function build(n: number, fetchedAt: string): ResearchItem[] {
  const c = COMPANIES[n - 1];
  const make = (kind: ResearchKind, i: number, x: { title: string; detail: string | null; source_url: string | null; confidence: number; published_at?: string | null; quote_found?: boolean }): ResearchItem => {
    const base = { kind, source_url: x.source_url, confidence: x.confidence, published_at: x.published_at ?? null };
    return { id: `${c.id}-${kind}-${i}`, organization_id: c.id, title: x.title, detail: x.detail, fetched_at: fetchedAt, ...base, ...gateResearchItem({ ...base, quote_found: x.quote_found ?? true }) };
  };
  return [
    ...(CLIENTS[n] ?? []).map(([title, detail, confidence, quote_found], i) => make('client', i, { title, detail, confidence, quote_found, source_url: `https://www.${c.primary_domain}/customers/${title.toLowerCase().replace(/[^a-z]+/g, '-')}` })),
    ...jobsFor(c.id).map((j, i) => make('job', i, { title: j.title, detail: [j.city, j.state].filter(Boolean).join(', '), source_url: j.url, confidence: 92, published_at: j.posted_at })),
    ...newsFor([c.id]).map((a, i) => make('news', i, { title: a.title, detail: a.snippet, source_url: a.url, confidence: 84, published_at: a.published_at })),
    ...c.technology_names.map((t, i) => make('tech', i, { title: t, detail: i === 0 ? 'Named in a current job post' : 'Detected by a technology index', source_url: i === 2 ? null : i === 0 ? `https://careers.${c.primary_domain}/jobs` : `https://stackindex.example/${c.primary_domain}`, confidence: [93, 76, 64][i] ?? 60 })),
  ];
}

export class MockResearchProvider implements ResearchProvider {
  readonly mode = 'mock' as const;

  async getCompanyResearch(organizationId: string): Promise<CompanyResearch> {
    const n = numberOf(organizationId);
    const days = RESEARCHED[n];
    if (!n || days === undefined) return { organization_id: organizationId, ran_at: null, items: [] };
    const at = daysAgo(days, 11);
    return { organization_id: organizationId, ran_at: at, items: build(n, at) };
  }

  async runResearch(organizationId: string): Promise<CompanyResearch> {
    const n = numberOf(organizationId);
    if (!n) throw new Error('Company not found.');
    // MOCK: a short wait so the running state is visible. Nothing is scraped and no credits are spent.
    await new Promise((r) => setTimeout(r, 900));
    const at = new Date().toISOString();
    return { organization_id: organizationId, ran_at: at, items: build(n, at) };
  }

  async latestSignals({ limit, maxAgeDays }: { limit: number; maxAgeDays: number }) {
    const since = new Date(Date.now() - maxAgeDays * 864e5).toISOString();
    const all = await Promise.all(COMPANIES.map((c) => this.getCompanyResearch(c.id)));
    return all.flatMap((r) => r.items)
      .filter((i) => (i.kind === 'job' || i.kind === 'news') && i.gate_status === 'pass' && (i.published_at ?? '') >= since)
      .sort((a, b) => b.published_at!.localeCompare(a.published_at!))
      .slice(0, limit);
  }
}
