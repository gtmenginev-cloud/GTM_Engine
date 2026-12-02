import { inRange, matchesLocation, matchesWords } from '@/lib/providers/apollo/match';
import type { ApolloOrganization, ApolloPeopleSearchParams, ApolloSeniority } from '@/lib/providers/apollo/types';
import { DEPARTMENTS, SENIORITY_LABEL } from './derive';

/**
 * Filters live in the URL, so a filtered view can be shared and a saved search is just a query string. Pure: the sidebar,
 * the loaders and the tests use the same definitions.
 */
export type FilterField = { key: string; label: string; type: 'text' | 'multi' | 'check'; placeholder?: string; options?: { value: string; label: string }[] };
export type Filters = Record<string, string[]>;

export const HEADCOUNT = [['1,200', 'Up to 200'], ['201,500', '201 to 500'], ['501,1000', '501 to 1,000'], ['1001,', 'Over 1,000']].map(([value, label]) => ({ value, label }));
export const REVENUE = [['20000000,50000000', '$20M to $50M'], ['50000001,100000000', '$50M to $100M'], ['100000001,250000000', '$100M to $250M'], ['250000001,500000000', '$250M to $500M']].map(([value, label]) => ({ value, label }));
export const INDUSTRIES = [['computer software', 'SaaS'], ['financial services', 'FinTech'], ['real estate', 'PropTech'], ['logistics & supply chain', 'Logistics'], ['hospital & health care', 'Healthcare']].map(([value, label]) => ({ value, label }));
export const industryLabel = (v: string | null) => INDUSTRIES.find((i) => i.value === v)?.label ?? v;

const COMMON: FilterField[] = [
  { key: 'industry', label: 'Industry', type: 'multi', options: INDUSTRIES },
  { key: 'headcount', label: 'Headcount', type: 'multi', options: HEADCOUNT },
  { key: 'location', label: 'Location', type: 'text', placeholder: 'State or city of the head office' },
  { key: 'revenue', label: 'Revenue', type: 'multi', options: REVENUE },
];
export const PEOPLE_FILTERS: FilterField[] = [
  { key: 'title', label: 'Title', type: 'text', placeholder: 'CTO, Head of QA' },
  { key: 'seniority', label: 'Seniority', type: 'multi', options: (['founder', 'c_suite', 'vp', 'head', 'director', 'manager', 'senior'] as ApolloSeniority[]).map((value) => ({ value, label: SENIORITY_LABEL[value] })) },
  { key: 'department', label: 'Department', type: 'multi', options: DEPARTMENTS.map((d) => ({ value: d, label: d })) },
  { key: 'company', label: 'Company', type: 'text', placeholder: 'Company name' },
  ...COMMON,
  { key: 'has_email', label: 'Has email', type: 'check' },
];
export const COMPANY_FILTERS: FilterField[] = [
  ...COMMON,
  { key: 'tech', label: 'Technology', type: 'text', placeholder: 'OutSystems' },
  { key: 'researched', label: 'Researched', type: 'check' },
  { key: 'available', label: 'Hide blocked', type: 'check' },
];

/** Keeps only known keys and, for lists of options, known values. `q` is the search box. */
export function parseFilters(sp: Record<string, string | string[] | undefined>, fields: FilterField[]): Filters {
  const out: Filters = {};
  for (const f of [{ key: 'q', label: '', type: 'text' } as FilterField, ...fields]) {
    const raw = sp[f.key];
    const values = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]).map((v) => v.trim().slice(0, 120)).filter(Boolean);
    const ok = f.type === 'multi' ? values.filter((v) => f.options!.some((o) => o.value === v)) : f.type === 'check' ? values.filter((v) => v === '1') : values.slice(0, 1);
    if (ok.length) out[f.key] = ok;
  }
  return out;
}

export function toQuery(f: Filters): string {
  const p = new URLSearchParams();
  for (const [k, vs] of Object.entries(f)) for (const v of vs) p.append(k, v);
  return p.toString();
}

/** Number of active filters, without the search box. */
export const countFilters = (f: Filters) => Object.entries(f).reduce((n, [k, v]) => n + (k === 'q' ? 0 : v.length), 0);

/**
 * Search parameters for Apollo, or null when nothing can match (a company name we do not know). Apollo takes one revenue
 * range, so several picked ranges become one from the lowest to the highest; the loader then removes the gaps.
 */
export function toPeopleSearch(f: Filters, known: Pick<ApolloOrganization, 'id' | 'name'>[]): ApolloPeopleSearchParams | null {
  const p: ApolloPeopleSearchParams = { page: 1, per_page: 100 };
  if (f.q) p.q_keywords = f.q[0];
  if (f.title) p.person_titles = f.title[0].split(',').map((t) => t.trim()).filter(Boolean);
  if (f.seniority) p.person_seniorities = f.seniority as ApolloSeniority[];
  if (f.industry) p.organization_industries = f.industry;
  if (f.headcount) p.organization_num_employees_ranges = f.headcount;
  if (f.location) p.organization_locations = f.location;
  if (f.has_email) p.contact_email_status = ['verified', 'unverified', 'likely to engage'];
  if (f.revenue) {
    const bounds = f.revenue.map((r) => r.split(',').map(Number));
    p.revenue_range = { min: Math.min(...bounds.map((b) => b[0])), max: Math.max(...bounds.map((b) => b[1])) };
  }
  if (f.company) {
    p.organization_ids = known.filter((o) => matchesWords(f.company[0], [o.name])).map((o) => o.id);
    if (!p.organization_ids.length) return null;
  }
  return p;
}

export function matchesCompany(f: Filters, o: ApolloOrganization): boolean {
  return (
    (!f.q || matchesWords(f.q[0], [o.name, o.primary_domain, o.short_description])) &&
    (!f.industry || f.industry.includes(o.industry ?? '')) &&
    (!f.headcount || f.headcount.some((r) => inRange(o.estimated_num_employees, r))) &&
    (!f.revenue || f.revenue.some((r) => inRange(o.annual_revenue, r))) &&
    (!f.location || matchesLocation(f.location[0], o)) &&
    (!f.tech || matchesWords(f.tech[0], o.technology_names))
  );
}
