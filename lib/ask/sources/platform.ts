import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { STATIC_ENGINE_HEALTH, STATIC_HOME, STATIC_INBOUND_LEADS } from '@/lib/demo/static-engines';
import { loadCampaignTasks, loadCrmDataHealth } from '@/lib/home/campaign';
import { loadKpi } from '@/lib/kpi/funnel';
import { loadManualTasks } from '@/lib/outbound/tasks';
import { accountPath, campaignPath, inboxItemPath, routes } from '@/lib/routes';
import { selectOnlyClient, type ReadDb } from '../read-db';
import type { AskCtx, AskSource, AskTool, SourceItem, UpdateItem, UpdateResult } from './types';

/**
 * Platform source: read-only tools over every module, through the user's own RLS client (DECISIONS D45).
 * "Requests" are pending Inbox approvals (approvals + artifacts), manual LinkedIn/call tasks (sequence_enrollments +
 * sequence_steps) and replies to handle; "updates" are the events log, signals, activities, replies and jobs.
 */
export const DEFAULT_ROWS = 10;
/** Said with every static-engine number, so Ask never presents sample data as live. */
export const STATIC_NOTE = 'Static mockup (roadmap, D42): sample numbers shown on the screens, not live data.';
export const MAX_ROWS = 25;
const limit = z.number().int().min(1).max(MAX_ROWS).default(DEFAULT_ROWS).describe(`Rows to return, at most ${MAX_ROWS}.`);
const id = (what: string) => z.string().uuid().describe(`${what} id (uuid) from an earlier tool result.`);
const text = (what: string) => z.string().trim().min(1).max(80).describe(what);

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function rows(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? data : data ? [data] : []) as Row[];
}
/** For ilike: % and _ are wildcards in the pattern, so a search term is matched literally. */
const like = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
const name = (r: Row | null | undefined, key = 'name') => (r && typeof r[key] === 'string' ? (r[key] as string) : '');

const record = (idv: string, label: string, href: string | undefined, data: Row): SourceItem => ({ kind: 'record', id: idv, label, href, data });

function tool<S extends z.ZodRawShape>(t: { name: string; description: string; input: z.ZodObject<S>; allowed?: (ctx: AskCtx) => boolean; run: (ctx: AskCtx, input: z.infer<z.ZodObject<S>>) => Promise<SourceItem[]> }): AskTool {
  return t as unknown as AskTool;
}

/** Live referral records (the referrals table), shared by list_referrals and static_engines. */
async function referralRecords(db: ReadDb, n: number, status?: string): Promise<SourceItem[]> {
  let q = db.select('referrals', 'id, referrer_type, status, sourced_or_influenced, created_at, account_id, accounts(name), people(full_name, title)');
  if (status) q = q.eq('status', status);
  return (await rows(q.order('created_at', { ascending: false }).limit(n))).map((r) =>
    record(r.id, `Referral · ${name(r.accounts) || 'account'} · ${r.status}`, r.account_id ? accountPath(r.account_id) : routes.referrals, { ...r, source: 'database' }),
  );
}

async function approverNames(db: ReadDb, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const ps = await rows(db.select('profiles', 'user_id, full_name').in('user_id', ids));
  return new Map(ps.map((p) => [p.user_id as string, p.full_name as string]));
}

const tools: AskTool[] = [
  // CRM ---------------------------------------------------------------------------------------------------------
  tool({
    name: 'search_accounts',
    description: 'Find CRM accounts (companies) by name or domain, lifecycle, industry or region.',
    input: z.object({ query: text('Part of the account name or domain.').optional(), lifecycle: text('Lifecycle, e.g. prospect, client, lost.').optional(), industry: text('Industry.').optional(), region: text('Region.').optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('accounts', 'id, name, domain, industry, employees, region, country, lifecycle, tier, source');
      if (i.query) q = q.or(`name.ilike.${like(i.query).replace(/[,()]/g, ' ')},domain.ilike.${like(i.query).replace(/[,()]/g, ' ')}`);
      if (i.lifecycle) q = q.eq('lifecycle', i.lifecycle);
      if (i.industry) q = q.ilike('industry', like(i.industry));
      if (i.region) q = q.ilike('region', like(i.region));
      return (await rows(q.order('name').limit(i.limit))).map((a) => record(a.id, a.name, accountPath(a.id), a));
    },
  }),
  tool({
    name: 'get_account',
    description: 'One account with its people (contacts), deals, account lock, latest activities and signals.',
    input: z.object({ account_id: id('Account') }),
    run: async ({ db }, i) => {
      const [acc, people, deals, acts, sigs, lock] = await Promise.all([
        rows(db.select('accounts', 'id, name, domain, industry, employees, region, country, revenue_usd, technologies, lifecycle, tier, source').eq('id', i.account_id).limit(1)),
        rows(db.select('people', 'id, full_name, title, seniority, email_status, committee_role, status').eq('account_id', i.account_id).limit(MAX_ROWS)),
        rows(db.select('deals', 'id, name, stage, value_usd, next_step, health, offers(name)').eq('account_id', i.account_id).limit(DEFAULT_ROWS)),
        rows(db.select('activities', 'kind, direction, summary, occurred_at').eq('account_id', i.account_id).order('occurred_at', { ascending: false }).limit(DEFAULT_ROWS)),
        rows(db.select('signals', 'kind, summary, source_url, confidence, detected_at, status').eq('account_id', i.account_id).order('detected_at', { ascending: false }).limit(DEFAULT_ROWS)),
        rows(db.select('account_locks', 'lock_type, until').eq('account_id', i.account_id).limit(1)),
      ]);
      if (!acc[0]) return [];
      return [record(acc[0].id, acc[0].name, accountPath(acc[0].id), { ...acc[0], people, deals, recent_activities: acts, signals: sigs, lock: lock[0] ?? null })];
    },
  }),
  tool({
    name: 'search_people',
    description: 'Find contacts (people at accounts) by name or title, optionally within one account.',
    input: z.object({ query: text('Part of the name or title.').optional(), account_id: id('Account').optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('people', 'id, full_name, title, seniority, email_status, committee_role, status, account_id, accounts(name)');
      if (i.query) q = q.or(`full_name.ilike.${like(i.query).replace(/[,()]/g, ' ')},title.ilike.${like(i.query).replace(/[,()]/g, ' ')}`);
      if (i.account_id) q = q.eq('account_id', i.account_id);
      return (await rows(q.limit(i.limit))).map((p) => record(p.id, `${p.full_name} · ${name(p.accounts)}`, accountPath(p.account_id), p));
    },
  }),
  tool({
    name: 'list_deals',
    description: 'Deals in the pipeline (sellers see only their own), optionally by stage or account.',
    input: z.object({ stage: text('Deal stage.').optional(), account_id: id('Account').optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('deals', 'id, name, stage, value_usd, source, next_step, health, account_id, accounts(name), offers(name)');
      if (i.stage) q = q.eq('stage', i.stage);
      if (i.account_id) q = q.eq('account_id', i.account_id);
      return (await rows(q.order('value_usd', { ascending: false }).limit(i.limit))).map((d) => record(d.id, `${d.name} · ${name(d.accounts)}`, accountPath(d.account_id), d));
    },
  }),
  // Campaigns and outbound -------------------------------------------------------------------------------------------
  tool({
    name: 'list_campaigns',
    description: 'Outbound campaigns and sub-campaigns with their offer and status.',
    input: z.object({ status: text('Campaign status.').optional(), query: text('Part of the campaign name.').optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('campaigns', 'id, name, status, region, parent_campaign_id, channels, offers(code, name)');
      if (i.status) q = q.eq('status', i.status);
      if (i.query) q = q.ilike('name', like(i.query));
      return (await rows(q.order('name').limit(i.limit))).map((c) => record(c.id, c.name, campaignPath(c.id), c));
    },
  }),
  tool({
    name: 'get_campaign',
    description: 'One campaign: brief, sub-campaigns, account counts by status, and its sequence steps.',
    input: z.object({ campaign_id: id('Campaign') }),
    run: async ({ db }, i) => {
      const [c, subs, cas, seqs] = await Promise.all([
        rows(db.select('campaigns', 'id, name, status, region, brief, channels, credit_budget, offers(code, name)').eq('id', i.campaign_id).limit(1)),
        rows(db.select('campaigns', 'id, name, status').eq('parent_campaign_id', i.campaign_id).limit(MAX_ROWS)),
        rows(db.select('campaign_accounts', 'status, stage_reached').eq('campaign_id', i.campaign_id).limit(2000)),
        rows(db.select('sequences', 'name, sequence_steps(step_order, channel, day_offset, template)').eq('campaign_id', i.campaign_id).limit(5)),
      ]);
      if (!c[0]) return [];
      const byStatus: Record<string, number> = {};
      for (const r of cas) byStatus[r.status ?? 'unknown'] = (byStatus[r.status ?? 'unknown'] ?? 0) + 1;
      return [record(c[0].id, c[0].name, campaignPath(c[0].id), { ...c[0], sub_campaigns: subs, accounts_by_status: byStatus, accounts_total: cas.length, sequences: seqs })];
    },
  }),
  tool({
    name: 'list_research_answers',
    description: 'Research table answers (with quote, source URL and confidence) for a campaign or an account.',
    input: z.object({ campaign_id: id('Campaign').optional(), account_id: id('Account').optional(), question_key: text('Research question key.').optional(), max_confidence: z.number().int().min(0).max(100).optional().describe('Only answers at or below this confidence, to find cells needing review.'), limit }),
    run: async ({ db }, i) => {
      let q = db.select('research_answers', 'id, question_key, value, quote, source_url, confidence, retrieved_at, status, account_id, campaign_id, accounts(name)');
      if (i.campaign_id) q = q.eq('campaign_id', i.campaign_id);
      if (i.account_id) q = q.eq('account_id', i.account_id);
      if (i.question_key) q = q.eq('question_key', i.question_key);
      if (i.max_confidence !== undefined) q = q.lte('confidence', i.max_confidence);
      return (await rows(q.order('retrieved_at', { ascending: false }).limit(i.limit))).map((r) => record(r.id, `${name(r.accounts)} · ${r.question_key}`, r.campaign_id ? campaignPath(r.campaign_id, 'research') : accountPath(r.account_id), r));
    },
  }),
  tool({
    name: 'list_gate_results',
    description: 'The 7 qualification gates per account in a campaign: pass, fail or blocked, with the reason.',
    input: z.object({ campaign_id: id('Campaign').optional(), account_id: id('Account').optional(), result: z.enum(['pass', 'fail', 'blocked']).optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('gate_results', 'id, gate, result, reason, run_at, campaign_id, account_id, accounts(name)');
      if (i.campaign_id) q = q.eq('campaign_id', i.campaign_id);
      if (i.account_id) q = q.eq('account_id', i.account_id);
      if (i.result) q = q.eq('result', i.result);
      return (await rows(q.order('run_at', { ascending: false }).limit(i.limit))).map((g) => record(g.id, `${name(g.accounts)} · gate ${g.gate} ${g.result}`, accountPath(g.account_id), g));
    },
  }),
  // Updates ---------------------------------------------------------------------------------------------------------
  tool({
    name: 'list_signals',
    description: 'Buying signals (job posts, new leaders, funding, site visits, reviews, replies), newest first.',
    input: z.object({ account_id: id('Account').optional(), kind: text('Signal kind.').optional(), since_days: z.number().int().min(1).max(365).optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('signals', 'id, kind, summary, source_url, confidence, detected_at, status, account_id, accounts(name)');
      if (i.account_id) q = q.eq('account_id', i.account_id);
      if (i.kind) q = q.eq('kind', i.kind);
      if (i.since_days) q = q.gte('detected_at', new Date(Date.now() - i.since_days * 864e5).toISOString());
      return (await rows(q.order('detected_at', { ascending: false }).limit(i.limit))).map((s) => record(s.id, `${name(s.accounts)} · ${s.kind}`, accountPath(s.account_id), s));
    },
  }),
  tool({
    name: 'list_activities',
    description: 'Timeline activities (emails, meetings, calls, notes, referrals), newest first.',
    input: z.object({ account_id: id('Account').optional(), kind: text('Activity kind.').optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('activities', 'id, kind, direction, summary, occurred_at, account_id, accounts(name)');
      if (i.account_id) q = q.eq('account_id', i.account_id);
      if (i.kind) q = q.eq('kind', i.kind);
      return (await rows(q.order('occurred_at', { ascending: false }).limit(i.limit))).map((a) => record(a.id, `${name(a.accounts)} · ${a.kind}`, accountPath(a.account_id), a));
    },
  }),
  tool({
    name: 'list_replies',
    description: 'Replies to sent emails with their classification; filter to the ones that need review.',
    input: z.object({ classification: z.enum(['interested', 'later', 'not_interested', 'ooo', 'unsubscribe', 'bounce']).optional(), needs_review: z.boolean().optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('replies', 'id, received_at, classification, return_date, body_excerpt, needs_review, touches(artifact_id, artifacts(accounts(name)))');
      if (i.classification) q = q.eq('classification', i.classification);
      if (i.needs_review !== undefined) q = q.eq('needs_review', i.needs_review);
      return (await rows(q.order('received_at', { ascending: false }).limit(i.limit))).map((r) => record(r.id, `Reply · ${name(r.touches?.artifacts?.accounts) || 'unknown account'}`, r.touches?.artifact_id ? inboxItemPath(r.touches.artifact_id) : routes.inbox, r));
    },
  }),
  tool({
    name: 'recent_updates',
    description: 'What changed recently, from the audit log (approvals, sends, research, KPI events, kill switch), newest first.',
    input: z.object({ since_hours: z.number().int().min(1).max(720).default(72), kind_prefix: z.string().regex(/^[a-z_.]{1,40}$/).optional().describe('Event kind prefix, e.g. "approval." or "kpi."'), limit }),
    run: async ({ db }, i) => {
      let q = db.select('events', 'id, actor, kind, ref_table, ref_id, data, at').gte('at', new Date(Date.now() - i.since_hours * 36e5).toISOString());
      if (i.kind_prefix) q = q.like('kind', `${i.kind_prefix.replace(/_/g, '\\_')}%`);
      const href = (e: Row) => (e.ref_id && e.ref_table === 'accounts' ? accountPath(e.ref_id) : e.ref_id && e.ref_table === 'campaigns' ? campaignPath(e.ref_id) : e.ref_id && e.ref_table === 'artifacts' ? inboxItemPath(e.ref_id) : undefined);
      return (await rows(q.order('at', { ascending: false }).limit(i.limit))).map((e) => record(e.id, `${e.kind} · ${String(e.at).slice(0, 10)}`, href(e), e));
    },
  }),
  tool({
    name: 'jobs_status',
    description: 'Background jobs: counts by kind and status, and the latest failures.',
    input: z.object({}),
    allowed: (ctx) => can.operate(ctx.user.roles),
    run: async ({ db }) => {
      const js = await rows(db.select('jobs', 'id, kind, status, attempts, last_error, updated_at').order('updated_at', { ascending: false }).limit(500));
      const counts: Record<string, Record<string, number>> = {};
      for (const j of js) (counts[j.kind] ??= {})[j.status] = (counts[j.kind]?.[j.status] ?? 0) + 1;
      const failures = js.filter((j) => j.status === 'failed').slice(0, 5).map((j) => ({ kind: j.kind, attempts: j.attempts, last_error: j.last_error, at: j.updated_at }));
      return [record('jobs', 'Background jobs', routes.adminIntegrations, { counts_by_kind_and_status: counts, latest_failures: failures, rows_considered: js.length })];
    },
  }),
  // Requests --------------------------------------------------------------------------------------------------------
  tool({
    name: 'list_inbox_requests',
    description: 'Pending approval requests in the Inbox (drafts waiting for a named human), with approver and guard results.',
    input: z.object({ mine_only: z.boolean().default(false).describe('Only requests waiting on the current user.'), limit }),
    run: async ({ db, user }, i) => {
      let q = db.select('approvals', 'id, artifact_id, approver_user_id, created_at, artifacts(kind, cohort, status, sequence_step, current_version, accounts(name), campaigns(name))').eq('state', 'pending');
      if (i.mine_only) q = q.eq('approver_user_id', user.id);
      const ap = await rows(q.order('created_at', { ascending: true }).limit(i.limit));
      const names = await approverNames(db, [...new Set(ap.map((a) => a.approver_user_id).filter(Boolean))]);
      const versions = ap.length ? await rows(db.select('artifact_versions', 'id, artifact_id, version').in('artifact_id', ap.map((a) => a.artifact_id))) : [];
      const current = versions.filter((v) => ap.some((a) => a.artifact_id === v.artifact_id && a.artifacts?.current_version === v.version));
      const guards = current.length ? await rows(db.select('guard_runs', 'artifact_version_id, phase, result').in('artifact_version_id', current.map((v) => v.id)).eq('phase', 'draft')) : [];
      return ap.map((a) => {
        const v = current.find((x) => x.artifact_id === a.artifact_id);
        const g = guards.filter((x) => x.artifact_version_id === v?.id);
        const guard_summary = { pass: g.filter((x) => x.result === 'pass').length, warn: g.filter((x) => x.result === 'warn').length, fail: g.filter((x) => x.result === 'fail').length };
        return record(a.artifact_id, `${a.artifacts?.kind ?? 'draft'} · ${name(a.artifacts?.accounts) || a.artifacts?.cohort || 'request'}`, inboxItemPath(a.artifact_id), {
          ...a,
          approver: names.get(a.approver_user_id) ?? null,
          waiting_on_me: a.approver_user_id === user.id,
          guard_summary,
        });
      });
    },
  }),
  tool({
    name: 'get_draft',
    description: 'One Inbox draft: its current subject and body, the evidence (citations) and the guard results.',
    input: z.object({ artifact_id: id('Artifact (draft)') }),
    run: async ({ db }, i) => {
      const art = await rows(db.select('artifacts', 'id, kind, cohort, status, current_version, sequence_step, accounts(name), campaigns(name)').eq('id', i.artifact_id).limit(1));
      if (!art[0]) return [];
      const ver = await rows(db.select('artifact_versions', 'id, version, subject, body, confidence').eq('artifact_id', i.artifact_id).eq('version', art[0].current_version).limit(1));
      const vid = ver[0]?.id;
      const [cites, guards, appr] = await Promise.all([
        vid ? rows(db.select('citations', 'claim_text, source_url, proof_items(code, result_text, anon_descriptor, status)').eq('artifact_version_id', vid).limit(MAX_ROWS)) : Promise.resolve([]),
        vid ? rows(db.select('guard_runs', 'phase, guard, result, detail').eq('artifact_version_id', vid).limit(50)) : Promise.resolve([]),
        rows(db.select('approvals', 'state, approver_user_id, decided_at').eq('artifact_id', i.artifact_id).limit(5)),
      ]);
      return [record(art[0].id, `${art[0].kind} · ${name(art[0].accounts) || art[0].cohort || 'draft'}`, inboxItemPath(art[0].id), { ...art[0], current: ver[0] ?? null, citations: cites, guards, approvals: appr })];
    },
  }),
  tool({
    name: 'list_manual_tasks',
    description: 'Manual outbound tasks (LinkedIn and call steps, never automated) that are due or upcoming.',
    input: z.object({ limit }),
    run: async ({ db }, i) => {
      const tasks = (await loadManualTasks(selectOnlyClient(db), 300)).slice(0, i.limit);
      return tasks.map((t) => record(t.id, `${t.channel} · ${t.p.full_name} · ${t.p.accounts?.name ?? ''}`, accountPath(t.p.account_id), { due: t.due.toISOString(), due_now: t.due <= new Date(), channel: t.channel, step: t.step, what: t.what, person: t.p.full_name, title: t.p.title, account: t.p.accounts?.name ?? null }));
    },
  }),
  // Home, referrals and the static engines (what the Home cards and sidebar show) ------------------------------------
  tool({
    name: 'home_task_queue',
    description: 'The Home task queue for the current user, exactly as the Campaign Home shows it: approvals waiting on them, replies to handle, LinkedIn steps due, research cells to review, and the sample inbound lead (marked static).',
    input: z.object({}),
    run: async ({ db, user }) =>
      (await loadCampaignTasks(selectOnlyClient(db), user.id)).map((t, i) =>
        record(`task:${i}:${t.type}`, `${t.type} · ${t.title}`, t.external ? undefined : t.href, { type: t.type, title: t.title, detail: t.sub, ...(t.static ? { static: true, note: STATIC_NOTE } : {}) }),
      ),
  }),
  tool({
    name: 'crm_data_health',
    description: 'CRM data health as on the Campaign Home: possible duplicate accounts, contacts with bounced email, past clients, champions who changed jobs.',
    input: z.object({}),
    run: async ({ db }) => [record('crm-health', 'CRM data health', routes.crmAccounts, { ...(await loadCrmDataHealth(selectOnlyClient(db))) })],
  }),
  tool({
    name: 'list_referrals',
    description: 'Referrals: the live referral records in the CRM database (referrer type, status, account, person). Use this for any question about referrals. The Referrals engine screen is a static mockup; its sample numbers are only a side note.',
    input: z.object({ status: text('Referral status.').optional(), limit }),
    run: async ({ db }, i) => referralRecords(db, i.limit, i.status),
  }),
  tool({
    name: 'static_engines',
    description: 'Inbound leads, social and content posts, and the Referrals engine numbers shown on Home and in the sidebar. These engines are static mockups (roadmap, D42): this returns their sample numbers, marked static, plus what really exists in the database (post drafts and the live referral records, which take precedence).',
    input: z.object({}),
    run: async ({ db }) => {
      const [{ count: posts }, live] = await Promise.all([db.select('artifacts', 'id', { count: 'exact', head: true }).eq('kind', 'post'), referralRecords(db, MAX_ROWS)]);
      const s = { static: true, note: STATIC_NOTE };
      return [
        record('static:inbound', 'Inbound (static mockup)', routes.inbound, { ...s, home_card: `Inbound leads ${STATIC_HOME.inboundLeadsCard.value} (${STATIC_HOME.inboundLeadsCard.note})`, sidebar_badge: STATIC_HOME.sidebarBadges.inbound, task_queue: STATIC_INBOUND_LEADS.map((l) => `${l.title} (${l.sub})`), manager_home: `${STATIC_ENGINE_HEALTH.inbound.value}, ${STATIC_ENGINE_HEALTH.inbound.note}` }),
        record('static:content', 'Content and social (static mockup)', routes.contentStudio, { ...s, social_this_week: STATIC_HOME.socialThisWeek, manager_home: `${STATIC_ENGINE_HEALTH.content.value} ${STATIC_ENGINE_HEALTH.content.note}`, post_drafts_in_database: posts ?? 0 }),
        record('static:referrals', 'Referrals engine (static mockup)', routes.referrals, { ...s, sidebar_badge: STATIC_HOME.sidebarBadges.referrals, manager_home: `${STATIC_ENGINE_HEALTH.referrals.value}, ${STATIC_ENGINE_HEALTH.referrals.note}`, live_referral_records: live.length, prefer: 'Answer referral questions from the live referral records returned with this result; these sample numbers are only a note.' }),
        // Database rows win over sample numbers (D49): the live referral records come with the static note.
        ...live,
      ];
    },
  }),
  // KPI, Brain, system ----------------------------------------------------------------------------------------------
  tool({
    name: 'kpi_funnel',
    description: 'KPI 4 funnel (contacted, engaged, meetings, qualified outcomes) for baseline and current waves, optionally one campaign.',
    input: z.object({ campaign_id: id('Campaign').optional() }),
    run: async ({ db }, i) => [record('kpi', 'KPI funnel', routes.homeManager, (await loadKpi(selectOnlyClient(db), i.campaign_id ? { campaignIds: [i.campaign_id] } : {})) as unknown as Row)],
  }),
  tool({
    name: 'list_offers',
    description: 'Indexnine offers in the Brain (code, name, family, buyer trigger).',
    input: z.object({}),
    run: async ({ db }) => (await rows(db.select('offers', 'id, code, name, family, buyer_trigger, active').order('code').limit(50))).map((o) => record(o.id, `${o.code} ${o.name}`, routes.brain, o)),
  }),
  tool({
    name: 'list_proof_items',
    description: 'Proof vault items (results with anonymized descriptors, source and status); find stale or expiring proof.',
    input: z.object({ offer_code: z.string().regex(/^[A-Z][0-9]{1,2}$/).optional().describe('Offer code, e.g. A4.'), status: z.enum(['draft', 'active', 'stale', 'conflicted', 'retired']).optional(), limit }),
    run: async ({ db }, i) => {
      let q = db.select('proof_items', `id, code, result_text, metric, anon_descriptor, naming, source_url, confidence, verified_at, expires_at, status, ${i.offer_code ? 'offers!inner(code, name)' : 'offers(code, name)'}`);
      if (i.offer_code) q = q.eq('offers.code', i.offer_code);
      if (i.status) q = q.eq('status', i.status);
      return (await rows(q.order('code').limit(i.limit))).map((p) => record(p.id, p.code, routes.brain, p));
    },
  }),
  tool({
    name: 'list_market',
    description: 'Brain market knowledge: ICP segments, buyer personas or competitors.',
    input: z.object({ kind: z.enum(['icp', 'personas', 'competitors']), limit }),
    run: async ({ db }, i) => {
      const q = i.kind === 'icp' ? db.select('icp_segments', 'id, name, rules, offers(code, name)') : i.kind === 'personas' ? db.select('personas', 'id, name, pains') : db.select('competitors', 'id, name, domain, notes');
      return (await rows(q.limit(i.limit))).map((r) => record(r.id, `${i.kind} · ${r.name}`, routes.brainMarket, r));
    },
  }),
  tool({
    name: 'system_status',
    description: 'Kill switch, paused jobs and the autonomy level of each action (who must approve what).',
    input: z.object({}),
    run: async ({ db }) => {
      const [s, a] = await Promise.all([rows(db.select('system_state', 'kill_switch, jobs_paused, jobs_paused_reason, set_at').limit(1)), rows(db.select('autonomy_settings', 'action, level, approver_rule, daily_cap').limit(50))]);
      return [record('system', 'System status and autonomy', routes.adminGuardrails, { ...(s[0] ?? {}), autonomy: a })];
    },
  }),
];

// Updates (DECISIONS D47) -------------------------------------------------------------------------------------------
export const UPDATES_PER_KIND = 5;
export const MAX_UPDATES = 20;
/** Without a cursor, the first poll looks back this far; an older cursor is clamped to the max look-back. */
export const FIRST_LOOKBACK_MS = 24 * 36e5;
export const MAX_LOOKBACK_MS = 7 * 864e5;

/** The time to read from: a valid ISO cursor, never in the future, at most 7 days back; otherwise the last 24 hours. */
export function updatesSince(cursor: string | undefined, now = Date.now()): string {
  const t = cursor ? Date.parse(cursor) : NaN;
  if (!Number.isFinite(t)) return new Date(now - FIRST_LOOKBACK_MS).toISOString();
  return new Date(Math.min(now, Math.max(t, now - MAX_LOOKBACK_MS))).toISOString();
}

/**
 * New items since the cursor, through the user's RLS ReadDb: new replies, new pending Inbox approvals, failed jobs
 * (operators only; error text is left out) and new signals. At most 5 per kind and 20 in all, newest first.
 * Strictly after the cursor (`gt`), so items already shown are not counted again.
 */
export async function platformUpdates(ctx: AskCtx, cursor?: string, now = Date.now()): Promise<UpdateResult> {
  const since = updatesSince(cursor, now);
  const { db } = ctx;
  const [replies, approvals, jobs, signals] = await Promise.all([
    rows(db.select('replies', 'id, received_at, classification, body_excerpt, needs_review, touches(artifact_id, artifacts(accounts(name)))').gt('received_at', since).order('received_at', { ascending: false }).limit(UPDATES_PER_KIND)),
    rows(db.select('approvals', 'id, artifact_id, approver_user_id, created_at, artifacts(kind, cohort, accounts(name))').eq('state', 'pending').gt('created_at', since).order('created_at', { ascending: false }).limit(UPDATES_PER_KIND)),
    can.operate(ctx.user.roles)
      ? rows(db.select('jobs', 'id, kind, attempts, updated_at').eq('status', 'failed').gt('updated_at', since).order('updated_at', { ascending: false }).limit(UPDATES_PER_KIND))
      : Promise.resolve([] as Row[]),
    rows(db.select('signals', 'id, kind, summary, detected_at, account_id, accounts(name)').gt('detected_at', since).order('detected_at', { ascending: false }).limit(UPDATES_PER_KIND)),
  ]);
  const clip = (s: unknown) => (typeof s === 'string' ? s.slice(0, 300) : undefined);
  const items: UpdateItem[] = [
    ...replies.map((r) => ({ id: `reply:${r.id}`, kind: 'reply', title: `Reply: ${r.classification ?? 'needs classification'}`, subtitle: name(r.touches?.artifacts?.accounts) || 'Unknown account', at: r.received_at, href: r.touches?.artifact_id ? inboxItemPath(r.touches.artifact_id) : routes.inbox, detail: clip(r.body_excerpt) })),
    ...approvals.map((a) => ({ id: `approval:${a.id}`, kind: 'approval', title: `Approval request: ${a.artifacts?.kind ?? 'draft'}`, subtitle: `${name(a.artifacts?.accounts) || a.artifacts?.cohort || 'Inbox'}${a.approver_user_id === ctx.user.id ? ' · waiting on you' : ''}`, at: a.created_at, href: inboxItemPath(a.artifact_id) })),
    ...jobs.map((j) => ({ id: `job:${j.id}`, kind: 'job', title: `Job failed: ${j.kind}`, subtitle: `${j.attempts} attempt${j.attempts === 1 ? '' : 's'}`, at: j.updated_at, href: routes.adminIntegrations })),
    ...signals.map((s) => ({ id: `signal:${s.id}`, kind: 'signal', title: `Signal: ${s.kind}`, subtitle: name(s.accounts) || 'Unknown account', at: s.detected_at, href: accountPath(s.account_id), detail: clip(s.summary) })),
  ]
    .filter((x) => typeof x.at === 'string')
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, MAX_UPDATES);
  const newest = items.reduce((m, x) => (Date.parse(x.at) > Date.parse(m) ? new Date(Date.parse(x.at)).toISOString() : m), since);
  return { items, cursor: newest };
}

export const platformSource: AskSource = {
  name: 'platform',
  about: 'GTM Engine records the user can see: CRM accounts, people and deals; campaigns, research answers and the 7 gates; signals, activities, replies and the audit log; Inbox approval requests and drafts; manual tasks; jobs; the KPI funnel; the Brain (offers, proof, ICPs, personas, competitors); kill switch and autonomy settings.',
  access: () => true,
  tools,
  unavailableNote: 'Some app records could not be read right now.',
  badge: ['platform update', 'platform updates'],
  checkUpdates: (ctx, cursor) => platformUpdates(ctx, cursor),
  summaryItems: async (ctx, ids, cursor) =>
    (await platformUpdates(ctx, cursor)).items
      .filter((u) => ids.includes(u.id))
      .map((u) => record(u.id, `${u.title} · ${u.subtitle}`, u.href, { kind: u.kind, title: u.title, subtitle: u.subtitle, at: u.at, ...(u.detail ? { detail: u.detail } : {}) })),
};
