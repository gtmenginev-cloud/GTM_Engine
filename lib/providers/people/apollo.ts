import 'server-only';
import { checkBudget, recordSpend } from '@/lib/budget/check';
import { APOLLO } from '@/lib/budget/prices';
import { MissingKeyError, type Meter } from '../meter';

/**
 * Apollo REST client. Endpoints, params and credit costs read from docs.apollo.io on 29 Nov 2026:
 *  - POST /mixed_people/api_search   0 credits, no emails (has_email flag only)
 *  - POST /mixed_companies/search    1 credit per page
 *  - GET  /organizations/enrich      1 credit per company
 *  - POST /people/match              1 credit if email/demographics found; phones never requested (D13)
 * Parameters are sent as query strings, as the API reference declares them.
 */
const BASE = 'https://api.apollo.io/api/v1';

export type ApolloPersonHit = { id: string; firstName: string; lastNameObfuscated: string | null; title: string | null; hasEmail: boolean; organizationName: string | null };
export type ApolloOrg = {
  id: string; name: string; primaryDomain: string | null; industry: string | null; employees: number | null;
  annualRevenue: number | null; technologies: string[]; city: string | null; state: string | null; country: string | null; linkedinUrl: string | null;
};
export type ApolloPerson = {
  id: string; name: string; title: string | null; seniority: string | null; email: string | null; emailStatus: string | null;
  linkedinUrl: string | null; organizationId: string | null; matchConfidence: string | null;
  organization: { name: string; primaryDomain: string | null; industry: string | null; employees: number | null; country: string | null; technologies: string[] } | null;
};

type Params = Record<string, string | number | boolean | (string | number)[] | undefined>;
function qs(p: Params) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) v.forEach((x) => u.append(`${k}[]`, String(x)));
    else u.append(k, String(v));
  }
  return u.toString();
}

export class ApolloProvider {
  private key: string;
  constructor(private meter: Meter) {
    const k = process.env.APOLLO_API_KEY;
    if (!k) throw new MissingKeyError('APOLLO_API_KEY');
    this.key = k;
  }

  private async call<T>(method: 'GET' | 'POST', path: string, params: Params): Promise<T> {
    const res = await fetch(`${BASE}${path}?${qs(params)}`, {
      method,
      headers: { 'x-api-key': this.key, 'Content-Type': 'application/json', 'Cache-Control': 'no-cache', accept: 'application/json' },
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Apollo ${path} ${res.status}: ${text.slice(0, 300)}`);
    return JSON.parse(text) as T;
  }

  /** Free people search: titles/seniorities at given domains. Never returns emails. */
  async searchPeople(p: { domains?: string[]; titles?: string[]; seniorities?: string[]; locations?: string[]; employeeRanges?: string[]; keywords?: string; page?: number; perPage?: number }) {
    await checkBudget(this.meter.db, 'apollo', APOLLO.peopleSearch, this.meter); // 0 credits, but respects kill switch and pause
    type R = { total_entries?: number; people?: { id: string; first_name?: string; last_name_obfuscated?: string; title?: string | null; has_email?: boolean; organization?: { name?: string } }[] };
    const r = await this.call<R>('POST', '/mixed_people/api_search', {
      q_organization_domains_list: p.domains, person_titles: p.titles, person_seniorities: p.seniorities, organization_locations: p.locations, organization_num_employees_ranges: p.employeeRanges, q_keywords: p.keywords, page: p.page ?? 1, per_page: p.perPage ?? 25,
    });
    return {
      total: r.total_entries ?? 0,
      people: (r.people ?? []).map<ApolloPersonHit>((x) => ({
        id: x.id, firstName: x.first_name ?? '', lastNameObfuscated: x.last_name_obfuscated ?? null, title: x.title ?? null,
        hasEmail: Boolean(x.has_email), organizationName: x.organization?.name ?? null,
      })),
    };
  }

  /** Company search (1 credit per page). Returns ids, names and domains; firmographics need enrichOrganization. */
  async searchOrganizations(p: { name?: string; domains?: string[]; locations?: string[]; employeeRanges?: string[]; technologyUids?: string[]; page?: number; perPage?: number }) {
    await checkBudget(this.meter.db, 'apollo', APOLLO.orgSearchPerPage, this.meter);
    type R = { pagination?: { total_entries?: number; total_pages?: number }; organizations?: { id: string; name: string; primary_domain?: string | null; linkedin_url?: string | null }[] };
    const r = await this.call<R>('POST', '/mixed_companies/search', {
      q_organization_name: p.name, q_organization_domains_list: p.domains, organization_locations: p.locations,
      organization_num_employees_ranges: p.employeeRanges, currently_using_any_of_technology_uids: p.technologyUids, page: p.page ?? 1, per_page: p.perPage ?? 25,
    });
    await recordSpend(this.meter.db, 'apollo', APOLLO.orgSearchPerPage, 0, `org search ${p.name ?? p.domains?.join(',') ?? ''}`, this.meter);
    return {
      total: r.pagination?.total_entries ?? 0,
      organizations: (r.organizations ?? []).map((o) => ({ id: o.id, name: o.name, primaryDomain: o.primary_domain ?? null, linkedinUrl: o.linkedin_url ?? null })),
    };
  }

  /** Organization enrichment (1 credit): headcount, industry, revenue (Apollo estimate), technologies. */
  async enrichOrganization(domain: string): Promise<ApolloOrg | null> {
    await checkBudget(this.meter.db, 'apollo', APOLLO.orgEnrich, this.meter);
    type O = { id: string; name: string; primary_domain?: string; industry?: string; estimated_num_employees?: number; annual_revenue?: number; technology_names?: string[]; city?: string; state?: string; country?: string; linkedin_url?: string };
    const r = await this.call<{ organization?: O }>('GET', '/organizations/enrich', { domain });
    await recordSpend(this.meter.db, 'apollo', r.organization ? APOLLO.orgEnrich : 0, 0, `org enrich ${domain}`, this.meter);
    const o = r.organization;
    if (!o) return null;
    return {
      id: o.id, name: o.name, primaryDomain: o.primary_domain ?? domain, industry: o.industry ?? null, employees: o.estimated_num_employees ?? null,
      annualRevenue: o.annual_revenue ?? null, technologies: o.technology_names ?? [], city: o.city ?? null, state: o.state ?? null, country: o.country ?? null, linkedinUrl: o.linkedin_url ?? null,
    };
  }

  /** Work email only (D13): reveal_personal_emails=false, no phone. Call only after research passes. */
  async enrichPersonEmail(apolloPersonId: string): Promise<ApolloPerson | null> {
    await checkBudget(this.meter.db, 'apollo', APOLLO.personEnrichEmail, this.meter);
    type P = { id: string; name?: string; title?: string; seniority?: string; email?: string | null; email_status?: string | null; linkedin_url?: string; organization_id?: string; match_confidence?: string; organization?: { name?: string; primary_domain?: string; industry?: string; estimated_num_employees?: number; country?: string; technology_names?: string[] } };
    const r = await this.call<{ person?: P }>('POST', '/people/match', { id: apolloPersonId, reveal_personal_emails: false, reveal_phone_number: false });
    const p = r.person;
    await recordSpend(this.meter.db, 'apollo', p?.email ? APOLLO.personEnrichEmail : 0, 0, `person enrich ${apolloPersonId}`, this.meter);
    if (!p) return null;
    return {
      id: p.id, name: p.name ?? '', title: p.title ?? null, seniority: p.seniority ?? null, email: p.email ?? null, emailStatus: p.email_status ?? null,
      linkedinUrl: p.linkedin_url ?? null, organizationId: p.organization_id ?? null, matchConfidence: p.match_confidence ?? null,
      organization: p.organization ? { name: p.organization.name ?? '', primaryDomain: p.organization.primary_domain ?? null, industry: p.organization.industry ?? null, employees: p.organization.estimated_num_employees ?? null, country: p.organization.country ?? null, technologies: p.organization.technology_names ?? [] } : null,
    };
  }
}

/** Maps Apollo email_status to ours. */
export function mapEmailStatus(s: string | null | undefined): 'verified' | 'catch_all' | 'invalid' | 'unknown' {
  const v = (s ?? '').toLowerCase();
  if (v === 'verified') return 'verified';
  if (v.includes('catch') || v === 'accept_all') return 'catch_all';
  if (v === 'invalid' || v === 'bounced') return 'invalid';
  return 'unknown';
}
