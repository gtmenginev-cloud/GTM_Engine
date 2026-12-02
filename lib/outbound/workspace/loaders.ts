import 'server-only';
import { APOLLO } from '@/lib/budget/prices';
import { ApolloSetupError } from '@/lib/providers/apollo/live';
import { getApollo } from '@/lib/providers/apollo';
import type { ApolloContact, ApolloOrganization, ApolloReportMetric, ApolloReportRequest } from '@/lib/providers/apollo/types';
import { getApprovals } from '@/lib/providers/approvals';
import type { DraftApproval, ReplyThread } from '@/lib/providers/approvals/types';
import { getResearch } from '@/lib/providers/research';
import type { CompanyResearch, ResearchItem } from '@/lib/providers/research/types';
import { getWorkspace } from '@/lib/providers/workspace';
import type { BlockedAccount } from '@/lib/providers/workspace/types';
import { weeksBack, type DraftRecord } from './analytics';
import { checkDraft, type DraftCheck } from './checks';
import { departmentFromTitle, seniorityFromTitle } from './derive';
import { matchesCompany, toPeopleSearch, type Filters } from './filters';
import { toUiSteps, type UiStep } from './steps';
import type { Activity, Block, CompanyRow, EnrolledRow, ListRow, PersonRow, Result, SequenceRow, TaskRow } from './types';

/**
 * What each Outbound screen needs, from the providers. This is the only place where Apollo shapes become row types. Opening a
 * screen calls only endpoints that cost 0 credits: people search, saved records, sequences and reports.
 */

/** Phone reveal price on top of the email credit (docs.apollo.io/docs/api-pricing, read 2 Dec 2026). */
export const PHONE_CREDITS = 8;

/** A setup problem (live mode without a connection) is shown on the screen. Any other error goes to error.tsx. */
export async function attempt<T>(load: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await load() };
  } catch (e) {
    if (e instanceof ApolloSetupError) return { ok: false, error: e.message };
    throw e;
  }
}

const ALL = { page: 1, per_page: 100 };
type Ctx = { orgs: ApolloOrganization[]; blocks: BlockedAccount[]; contacts: ApolloContact[] };

async function context(): Promise<Ctx> {
  const [orgs, blocks, { contacts }] = await Promise.all([getWorkspace().knownOrganizations(), getWorkspace().blockedAccounts(), getApollo().searchContacts(ALL)]);
  return { orgs, blocks, contacts };
}
const blockOf = (c: Pick<Ctx, 'blocks'>, orgId: string | null | undefined): Block | null => {
  const b = c.blocks.find((x) => x.organization_id === orgId);
  return b ? { kind: b.kind, reason: b.reason } : null;
};
const place = (o: { city: string | null; state: string | null }) => [o.city, o.state].filter(Boolean).join(', ') || null;

function toCompanyRow(o: ApolloOrganization, c: Ctx, researchedAt: string | null): CompanyRow {
  const people = c.contacts.filter((x) => x.organization_id === o.id);
  return {
    id: o.id, name: o.name, domain: o.primary_domain, industry: o.industry, employees: o.estimated_num_employees, revenue: o.annual_revenue, revenue_printed: o.annual_revenue_printed,
    location: place(o), founded: o.founded_year, growth12: o.organization_headcount_twelve_month_growth, tech: o.technology_names, about: o.short_description, website: o.website_url,
    contacts: people.length, last_activity: people.map((p) => p.last_activity_date ?? '').sort().at(-1) || null, researched_at: researchedAt, block: blockOf(c, o.id),
  };
}

// ---------------------------------------------------------------------------------------------------- People and companies

export async function loadPeople(f: Filters, limitTo?: string[]): Promise<{ rows: PersonRow[]; loaded: number; total: number }> {
  const c = await context();
  const params = toPeopleSearch(f, c.orgs);
  if (!params) return { rows: [], loaded: 0, total: 0 };
  if (limitTo) params.organization_ids = limitTo;
  const { people, total_entries } = await getApollo().searchPeople(params);
  const rows = people.map((h): PersonRow => {
    const contact = c.contacts.find((x) => x.person_id === h.id);
    // Search results name the company but give no organization id.
    const org = c.orgs.find((o) => o.name === h.organization?.name) ?? null;
    return {
      id: h.id, first_name: h.first_name, last_name_masked: h.last_name_obfuscated ?? '', title: h.title, seniority: seniorityFromTitle(h.title), department: departmentFromTitle(h.title),
      company: org ? { id: org.id, name: org.name, industry: org.industry, employees: org.estimated_num_employees, revenue: org.annual_revenue, revenue_printed: org.annual_revenue_printed, location: place(org) } : null,
      company_name: h.organization?.name ?? null, has_email: h.has_email, has_phone: h.has_direct_phone === 'Yes', email_cost: contact?.email ? 0 : APOLLO.personEnrichEmail, phone_cost: PHONE_CREDITS, saved: Boolean(contact), block: blockOf(c, org?.id),
    };
  });
  const inRevenue = (r: PersonRow) => !f.revenue || f.revenue.some((x) => { const [min, max] = x.split(',').map(Number); return r.company?.revenue != null && r.company.revenue >= min && r.company.revenue <= max; });
  return { rows: rows.filter((r) => inRevenue(r) && (!f.department || f.department.includes(r.department ?? ''))), loaded: people.length, total: total_entries };
}

export async function loadCompanies(f: Filters): Promise<CompanyRow[]> {
  const c = await context();
  const research = getResearch();
  const rows = await Promise.all(c.orgs.filter((o) => matchesCompany(f, o)).map(async (o) => toCompanyRow(o, c, (await research.getCompanyResearch(o.id)).ran_at)));
  return rows.filter((r) => (!f.researched || r.researched_at) && (!f.available || !r.block));
}

export type CompanyDetail = { company: CompanyRow; people: PersonRow[]; research: CompanyResearch; activity: Activity[] };

export async function loadCompany(id: string): Promise<CompanyDetail | null> {
  const c = await context();
  const org = c.orgs.find((o) => o.id === id);
  if (!org) return null;
  const apollo = getApollo();
  const [people, research, { emailer_messages }, { phone_calls }, { opportunities }] = await Promise.all([
    loadPeople({}, [id]), getResearch().getCompanyResearch(id), apollo.searchEmailerMessages(ALL), apollo.searchCalls(ALL), apollo.searchOpportunities(ALL),
  ]);
  const mine = c.contacts.filter((x) => x.organization_id === id);
  const name = (contactId: string | null) => mine.find((x) => x.id === contactId)?.name;
  const statuses = mine.flatMap((p) => p.contact_campaign_statuses.map((s) => ({ p, s })));
  const accountIds = new Set(mine.map((x) => x.account_id));
  const activity: Activity[] = [
    ...emailer_messages.filter((m) => name(m.contact_id)).map((m): Activity => ({ at: m.completed_at ?? m.created_at, kind: 'email', text: `Step ${m.campaign_position} email to ${name(m.contact_id)}${m.bounce ? ' (bounced)' : ''}` })),
    ...statuses.filter(({ s }) => s.inactive_reason === 'Replied').map(({ p, s }): Activity => ({ at: s.finished_at ?? s.paused_at ?? s.added_at, kind: 'reply', text: `${p.name} replied` })),
    ...statuses.map(({ p, s }): Activity => ({ at: s.added_at, kind: 'sequence', text: `${p.name} was added to a sequence` })),
    ...phone_calls.filter((x) => name(x.contact_id)).map((x): Activity => ({ at: x.start_time, kind: 'call', text: `Call to ${name(x.contact_id)}: ${x.status}. ${x.note_text}` })),
    ...opportunities.filter((d) => accountIds.has(d.account_id)).map((d): Activity => ({ at: d.created_at, kind: 'deal', text: `Deal opened: ${d.name} (${d.stage_name})` })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { company: toCompanyRow(org, c, research.ran_at), people: people.rows, research, activity };
}

// ----------------------------------------------------------------------------------------------------- Lists and sequences

export async function loadLists(): Promise<ListRow[]> {
  return (await getApollo().getLabels()).flatMap((l) => (l.modality === 'emailer_campaigns' ? [] : [{ id: l.id, name: l.name, modality: l.modality, count: l.cached_count, updated_at: l.updated_at }]));
}

export async function loadListMembers(list: ListRow): Promise<{ people: PersonRow[]; companies: CompanyRow[] }> {
  if (list.modality === 'accounts') {
    const [{ accounts }, all] = await Promise.all([getApollo().searchAccounts({ account_label_ids: [list.id], ...ALL }), loadCompanies({})]);
    return { people: [], companies: all.filter((c) => accounts.some((a) => a.organization_id === c.id)) };
  }
  const [{ contacts }, { rows }] = await Promise.all([getApollo().searchContacts({ contact_label_ids: [list.id], ...ALL }), loadPeople({})]);
  return { people: rows.filter((r) => contacts.some((c) => c.person_id === r.id)), companies: [] };
}

export async function loadSequences(): Promise<SequenceRow[]> {
  const [{ emailer_campaigns }, { contacts }] = await Promise.all([getApollo().searchSequences(ALL), getApollo().searchContacts(ALL)]);
  return emailer_campaigns.filter((s) => !s.archived).map((s) => {
    const enrolled = contacts.flatMap((c) => c.contact_campaign_statuses.filter((x) => x.emailer_campaign_id === s.id));
    return {
      id: s.id, name: s.name, active: s.active, steps: s.num_steps, contacted: s.unique_delivered + s.unique_bounced, active_contacts: enrolled.filter((x) => x.status === 'active').length,
      delivered: s.unique_delivered, replied: s.unique_replied, bounced: s.unique_bounced, meetings: s.unique_demoed, last_used_at: s.last_used_at,
    };
  });
}

/** Per step: people waiting at it, people past it, and replies and bounces of its email. */
export type StepStats = Record<string, { active: number; finished: number; replied: number; bounced: number }>;
export type SequencePage = { sequence: SequenceRow; steps: UiStep[]; stats: StepStats; enrolled: EnrolledRow[] };

export async function loadSequence(id: string): Promise<SequencePage | null> {
  const [all, detail, { contacts }, { emailer_messages }] = await Promise.all([loadSequences(), getWorkspace().sequenceDetail(id), getApollo().searchContacts(ALL), getApollo().searchEmailerMessages({ emailer_campaign_ids: [id], ...ALL })]);
  const sequence = all.find((s) => s.id === id);
  if (!sequence || !detail) return null;
  const at = (stepId: string) => emailer_messages.filter((m) => m.emailer_step_id === stepId);
  return {
    sequence,
    steps: toUiSteps(detail),
    stats: Object.fromEntries(detail.emailer_steps.map((s) => [s.id, { active: s.counts.active + s.counts.paused, finished: s.counts.finished, replied: at(s.id).filter((m) => m.replied).length, bounced: s.counts.bounced }])),
    enrolled: contacts.flatMap((c) => c.contact_campaign_statuses.filter((s) => s.emailer_campaign_id === id).map((s) => ({ id: c.person_id ?? c.id, name: c.name, sub: c.title, company: c.organization_name, status: s.status, step: s.current_step_position, added_at: s.added_at, note: s.inactive_reason }))),
  };
}

// --------------------------------------------------------------------------------------------- Approvals, replies and tasks

export type DraftWithChecks = DraftApproval & { checks: DraftCheck[]; original: ReplyThread['messages'][number] | null };

export async function loadApprovals(killSwitchOn: boolean): Promise<DraftWithChecks[]> {
  const src = getApprovals();
  const [drafts, threads] = await Promise.all([src.listPending(), src.listThreads()]);
  const rows = await Promise.all(drafts.map(async (d) => {
    const facts = await src.factsFor(d.id);
    const checks = facts ? checkDraft(facts, { subject: d.draft_subject, body: d.draft_body, recipient: d.recipient, step: d.sequence?.step ?? 1 }, killSwitchOn) : [];
    return { ...d, checks, original: threads.find((t) => t.id === d.thread_id)?.messages.findLast((m) => m.direction === 'in') ?? null };
  }));
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function loadReplies() {
  const [threads, drafts] = await Promise.all([getApprovals().listThreads(), getApprovals().listPending()]);
  return { threads: threads.sort((a, b) => b.received_at.localeCompare(a.received_at)), drafts: drafts.filter((d) => d.kind === 'reply').map((d) => ({ id: d.id, body: d.draft_body })) };
}

export async function loadTasks(): Promise<TaskRow[]> {
  const [{ tasks }, { contacts }] = await Promise.all([getApollo().searchTasks({ sort_by_field: 'task_due_at', ...ALL }), getApollo().searchContacts(ALL)]);
  return tasks.map((t) => {
    const c = contacts.find((x) => x.id === t.contact_id);
    return { id: t.id, kind: t.type === 'call' ? 'call' : t.type.startsWith('linkedin') ? 'linkedin' : 'follow_up', title: t.title ?? 'Task', note: t.note, due_at: t.due_at, priority: t.priority, status: t.status, person: c?.name ?? null, company: c?.organization_name ?? null, linkedin_url: c?.linkedin_url ?? null };
  });
}

// ------------------------------------------------------------------------------------------------------- Home and analytics

const METRICS: ApolloReportMetric[] = ['num_emails_sent', 'num_emails_replied', 'num_emails_bounced', 'num_all_meetings_scheduled_via_email'];
const report = (group: ApolloReportRequest['group_by'][number]['name'], range: 30 | 90, sequenceId: string | null): ApolloReportRequest => ({
  metrics: METRICS.map((value) => ({ value, smart_datetime_reference: 'activity_datetime', smart_user_id_reference: 'user_id' })),
  group_by: [{ name: group }], sorts: [], filters: sequenceId ? { emailer_campaign_ids: [sequenceId] } : {}, group_by_totals_selected: false, pivot_group_by_totals_selected: false, date_ranges: [{ modality: range === 30 ? 'last_30_days' : 'last_3_months' }],
});

export type Outcomes = { key: string; sent: number; replies: number; bounced: number; meetings: number };
export type AnalyticsData = { records: DraftRecord[]; weeks: string[]; byWeek: Outcomes[]; bySequence: Outcomes[]; sequences: { id: string; name: string }[] };

export async function loadAnalytics(range: 30 | 90, sequenceId: string | null): Promise<AnalyticsData> {
  const apollo = getApollo();
  const src = getApprovals();
  const [week, seq, sequences, decisions, pending] = await Promise.all([apollo.syncReport(report('smart_datetime_week', range, sequenceId)), apollo.syncReport(report('emailer_campaign_id', range, sequenceId)), loadSequences(), src.listDecisions(), src.listPending()]);
  const rows = (r: typeof week, dim: 'smart_datetime_week' | 'emailer_campaign_id'): Outcomes[] => (r.response.table_response[dim]?.buckets ?? []).map((b) => ({ key: b.key, sent: b.num_emails_sent ?? 0, replies: b.num_emails_replied ?? 0, bounced: b.num_emails_bounced ?? 0, meetings: b.num_all_meetings_scheduled_via_email ?? 0 }));
  const since = new Date(Date.now() - (range === 30 ? 30 : 92) * 864e5).toISOString();
  const records: DraftRecord[] = [
    ...decisions.map((d) => ({ id: d.id, sequence_id: d.sequence_id, outcome: d.outcome, at: d.decided_at })),
    ...pending.map((d) => ({ id: d.id, sequence_id: d.sequence?.id ?? null, outcome: 'pending' as const, at: d.created_at })),
  ].filter((r) => r.at >= since && (!sequenceId || r.sequence_id === sequenceId));
  return { records, weeks: weeksBack(range === 30 ? 30 : 92), byWeek: rows(week, 'smart_datetime_week'), bySequence: rows(seq, 'emailer_campaign_id'), sequences: sequences.map(({ id, name }) => ({ id, name })) };
}

export type Signal = ResearchItem & { company: string };
export async function loadHome(killSwitchOn: boolean) {
  const c = await context();
  const [{ opportunities }, sequences, approvals, signals, { threads }, research] = await Promise.all([
    getApollo().searchOpportunities({ opportunity_is_closed: false, ...ALL }), loadSequences(), loadApprovals(killSwitchOn), getResearch().latestSignals({ limit: 6, maxAgeDays: 30 }), loadReplies(), Promise.all(c.orgs.map((o) => getResearch().getCompanyResearch(o.id))),
  ]);
  const open = c.orgs.filter((o) => !blockOf(c, o.id));
  return {
    companies: { open: open.length, blocked: c.orgs.length - open.length, researched: research.filter((r) => r.ran_at).map((r) => r.organization_id) },
    openCompanyIds: open.map((o) => o.id),
    deals: { count: opportunities.length, amount: opportunities.reduce((n, d) => n + (d.amount ?? 0), 0) },
    sequences, approvals, threads,
    signals: signals.map((s): Signal => ({ ...s, company: c.orgs.find((o) => o.id === s.organization_id)?.name ?? '' })),
  };
}
