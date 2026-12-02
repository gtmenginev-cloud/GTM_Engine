import 'server-only';
import { COMPANIES } from './fixtures/companies';
import { buildWorld, type MockWorld } from './fixtures/engagement';
import { PEOPLE } from './fixtures/people';
import { jobsFor, newsFor } from './fixtures/signals';
import { inRange, matchesLocation, matchesWords } from './match';
import type { ApolloProvider } from './provider';
import type { ApolloPagination, ApolloReportBucket, ApolloReportMetric, ApolloReportRequest, ApolloReportResponse } from './types';

/** MOCK: the fixture world, rebuilt once a day so relative dates stay current. Shared with the other mock sources. */
let cache: { day: string; world: MockWorld } | null = null;
export function mockWorld(now = new Date()): MockWorld {
  const day = now.toISOString().slice(0, 10);
  if (cache?.day !== day) cache = { day, world: buildWorld(now) };
  return cache.world;
}

function paginate<T>(rows: T[], page = 1, perPage = 25): { pagination: ApolloPagination; rows: T[] } {
  return { pagination: { page, per_page: perPage, total_entries: rows.length, total_pages: Math.max(1, Math.ceil(rows.length / perPage)) }, rows: rows.slice((page - 1) * perPage, page * perPage) };
}

/**
 * MOCK: answers like Apollo, from fixtures. It applies the documented search parameters with simple matching and leaves out
 * what the real endpoint leaves out (people search never returns an email), so screens built on it survive the real one.
 */
export class MockApolloProvider implements ApolloProvider {
  readonly mode = 'mock' as const;

  async searchPeople(p: Parameters<ApolloProvider['searchPeople']>[0]) {
    const hits = PEOPLE.filter(({ person, companyNo, hit }) => {
      const org = COMPANIES[companyNo - 1];
      const title = (person.title ?? '').toLowerCase();
      if (p.person_titles?.length && !p.person_titles.some((t) => title.includes(t.toLowerCase()))) return false;
      if (p.person_seniorities?.length && !p.person_seniorities.some((s) => s === person.seniority)) return false;
      if (p.q_keywords && !matchesWords(p.q_keywords, [person.name, person.title, org.name, org.industry])) return false;
      if (p.q_person_name && !matchesWords(p.q_person_name, [person.name])) return false;
      if (p.organization_ids?.length && !p.organization_ids.includes(org.id)) return false;
      if (p.q_organization_domains_list?.length && !p.q_organization_domains_list.includes(org.primary_domain ?? '')) return false;
      if (p.organization_industries?.length && !p.organization_industries.includes(org.industry ?? '')) return false;
      if (p.organization_locations?.length && !p.organization_locations.some((l) => matchesLocation(l, org))) return false;
      if (p.person_locations?.length && !p.person_locations.some((l) => matchesLocation(l, person))) return false;
      if (p.organization_num_employees_ranges?.length && !p.organization_num_employees_ranges.some((r) => inRange(org.estimated_num_employees, r))) return false;
      if (p.revenue_range && !inRange(org.annual_revenue, `${p.revenue_range.min ?? 0},${p.revenue_range.max ?? Number.MAX_SAFE_INTEGER}`)) return false;
      if (p.contact_email_status?.length && !p.contact_email_status.includes((person.email_status ?? 'unavailable') as 'verified')) return false;
      return Boolean(hit.id);
    }).map((x) => x.hit);
    const { rows } = paginate(hits, p.page, p.per_page);
    return { total_entries: hits.length, people: rows };
  }

  async matchPerson(p: Parameters<ApolloProvider['matchPerson']>[0]) {
    const x = PEOPLE.find((m) => m.person.id === p.id);
    if (!x) return { person: null };
    const contact = mockWorld().contacts.find((c) => c.person_id === x.person.id) ?? null;
    // MOCK: the real API delivers phones later through a webhook and answers "pending" first. Here the number is in the first answer.
    const phones = p.reveal_phone_number && x.phone ? [{ raw_number: x.phone, sanitized_number: x.phone.replace(/[^\d+]/g, ''), type: 'mobile', position: 0, status: 'valid_number' }] : [];
    const asContact = contact ?? (phones.length ? { ...mockWorld().contacts[0], id: `${x.person.id}c`, person_id: x.person.id, name: x.person.name, email: x.person.email, label_ids: [], emailer_campaign_ids: [], contact_campaign_statuses: [] } : null);
    return { person: { ...x.person, contact_id: contact?.id ?? null, contact: asContact ? { ...asContact, phone_numbers: phones } : null, revealed_for_current_team: true } };
  }

  async searchOrganizations(p: Parameters<ApolloProvider['searchOrganizations']>[0]) {
    const orgs = COMPANIES.filter((o) =>
      (!p.q_organization_name || matchesWords(p.q_organization_name, [o.name])) &&
      (!p.organization_ids?.length || p.organization_ids.includes(o.id)) &&
      (!p.q_organization_domains_list?.length || p.q_organization_domains_list.includes(o.primary_domain ?? '')) &&
      (!p.organization_industries?.length || p.organization_industries.includes(o.industry ?? '')) &&
      (!p.organization_locations?.length || p.organization_locations.some((l) => matchesLocation(l, o))) &&
      (!p.organization_num_employees_ranges?.length || p.organization_num_employees_ranges.some((r) => inRange(o.estimated_num_employees, r))) &&
      (!p.revenue_range || inRange(o.annual_revenue, `${p.revenue_range.min ?? 0},${p.revenue_range.max ?? Number.MAX_SAFE_INTEGER}`)),
    );
    const { pagination, rows } = paginate(orgs, p.page, p.per_page);
    return {
      pagination,
      accounts: [],
      organizations: rows.map(({ id, name, website_url, linkedin_url, primary_domain, phone, founded_year, logo_url, owned_by_organization_id }) => ({ id, name, website_url, linkedin_url, primary_domain, phone, founded_year, logo_url, owned_by_organization_id })),
    };
  }

  async enrichOrganization({ domain }: { domain: string }) {
    return { organization: COMPANIES.find((o) => o.primary_domain === domain) ?? null };
  }

  async getJobPostings({ organization_id }: { organization_id: string }) {
    return { organization_job_postings: jobsFor(organization_id) };
  }

  async searchNews(p: Parameters<ApolloProvider['searchNews']>[0]) {
    const all = newsFor(p.organization_ids).filter((n) => !p.categories?.length || n.event_categories.some((c) => p.categories!.includes(c)));
    const { pagination, rows } = paginate(all, p.page, p.per_page);
    return { pagination, news_articles: rows };
  }

  async searchAccounts(p: Parameters<ApolloProvider['searchAccounts']>[0]) {
    const all = mockWorld().accounts.filter((a) => (!p.q_organization_name || matchesWords(p.q_organization_name, [a.name])) && (!p.account_label_ids?.length || p.account_label_ids.some((l) => a.label_ids.includes(l))));
    const { pagination, rows } = paginate(all, p.page, p.per_page);
    return { pagination, accounts: rows };
  }

  async searchContacts(p: Parameters<ApolloProvider['searchContacts']>[0]) {
    const all = mockWorld().contacts.filter((c) => (!p.q_keywords || matchesWords(p.q_keywords, [c.name, c.title, c.organization_name, c.email])) && (!p.contact_label_ids?.length || p.contact_label_ids.some((l) => c.label_ids.includes(l))));
    const { pagination, rows } = paginate(all, p.page, p.per_page);
    return { pagination, contacts: rows };
  }

  async searchOpportunities(p: Parameters<ApolloProvider['searchOpportunities']>[0]) {
    const all = mockWorld().deals.filter((d) => (!p.account_ids?.length || p.account_ids.includes(d.account_id ?? '')) && (p.opportunity_is_closed === undefined || d.is_closed === p.opportunity_is_closed) && (!p.q_opportunity_name || matchesWords(p.q_opportunity_name, [d.name])));
    const { pagination, rows } = paginate(all, p.page, p.per_page);
    return { pagination, opportunities: rows };
  }

  async getLabels() {
    return mockWorld().labels;
  }

  async searchSequences(p: Parameters<ApolloProvider['searchSequences']>[0]) {
    const all = mockWorld().campaigns.filter((c) => !p.q_name || matchesWords(p.q_name, [c.name]));
    const { pagination, rows } = paginate(all, p.page, p.per_page);
    return { pagination, emailer_campaigns: rows };
  }

  async getContactSequenceActivity({ contact_id, sequence_id, per_page = 50 }: Parameters<ApolloProvider['getContactSequenceActivity']>[0]) {
    const w = mockWorld();
    const c = w.contacts.find((x) => x.id === contact_id);
    const events = (c?.contact_campaign_statuses ?? []).filter((s) => !sequence_id || s.emailer_campaign_id === sequence_id).flatMap((s) => {
      const base = { sequence_id: s.emailer_campaign_id, sequence_name: w.campaigns.find((x) => x.id === s.emailer_campaign_id)?.name ?? '' };
      const reply = w.messages.find((m) => m.contact_id === contact_id && m.replied);
      return [
        { type: 'enrolled' as const, occurred_at: s.added_at, step_position: 1, ...base },
        ...(reply ? [{ type: 'replied' as const, occurred_at: s.finished_at ?? s.paused_at ?? reply.completed_at!, emailer_message_id: reply.id, ...base }] : []),
        ...(s.paused_at ? [{ type: 'paused' as const, occurred_at: s.paused_at, reason: s.inactive_reason ?? '', ...base }] : []),
        ...(s.finished_at && !reply ? [{ type: 'completed' as const, occurred_at: s.finished_at, ...base }] : []),
      ];
    });
    return { contact_id, events: events.sort((a, b) => b.occurred_at.localeCompare(a.occurred_at)).slice(0, per_page) };
  }

  async searchEmailerMessages(p: Parameters<ApolloProvider['searchEmailerMessages']>[0]) {
    const all = mockWorld().messages.filter((m) => (!p.emailer_campaign_ids?.length || p.emailer_campaign_ids.includes(m.emailer_campaign_id ?? '')) && (!p.emailer_message_reply_classes?.length || p.emailer_message_reply_classes.some((r) => r === m.reply_class)) && (!p.q_keywords || matchesWords(p.q_keywords, [m.subject, m.to_name])));
    return { emailer_messages: paginate(all, p.page, p.per_page).rows };
  }

  async searchTasks(p: Parameters<ApolloProvider['searchTasks']>[0]) {
    const { pagination, rows } = paginate([...mockWorld().tasks].sort((a, b) => a.due_at.localeCompare(b.due_at)), p.page, p.per_page);
    return { pagination, tasks: rows };
  }

  async searchCalls(p: Parameters<ApolloProvider['searchCalls']>[0]) {
    const { pagination, rows } = paginate(mockWorld().calls, p.page, p.per_page);
    return { pagination, phone_calls: rows };
  }

  async syncReport(r: ApolloReportRequest): Promise<ApolloReportResponse> {
    const w = mockWorld();
    const dim = r.group_by[0]?.name;
    if (!dim) return { response: { table_response: {} } };
    const days = { last_30_days: 30, last_3_months: 92, all_time: Infinity }[r.date_ranges[0]?.modality ?? 'all_time'];
    const since = days === Infinity ? '' : new Date(Date.now() - days * 864e5).toISOString();
    const rows = w.messages.filter((m) => m.completed_at! >= since && (!r.filters.emailer_campaign_ids?.length || r.filters.emailer_campaign_ids.includes(m.emailer_campaign_id ?? '')));
    const value: Record<ApolloReportMetric, (m: (typeof rows)[number]) => boolean> = { num_emails_sent: () => true, num_emails_replied: (m) => m.replied === true, num_emails_bounced: (m) => m.bounce === true, num_all_meetings_scheduled_via_email: (m) => m.demoed === true };
    const buckets = new Map<string, ApolloReportBucket>();
    for (const m of rows) {
      const key = dim === 'emailer_campaign_id' ? m.emailer_campaign_id! : weekStart(m.completed_at!);
      const b = buckets.get(key) ?? { key, readable_key: dim === 'emailer_campaign_id' ? m.campaign_name! : key };
      for (const { value: v } of r.metrics) b[v] = (b[v] ?? 0) + (value[v](m) ? 1 : 0);
      buckets.set(key, b);
    }
    return { response: { table_response: { [dim]: { buckets: [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)) } } } };
  }
}

/** Monday of the week, as Apollo-style "YYYY-MM-DD". */
export function weekStart(iso: string) {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
