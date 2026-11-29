import 'server-only';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { can, type Role } from '@/lib/auth/roles';
import { storeExternalDraft } from '@/lib/drafts/store';
import { runAndSaveGates } from '@/lib/gates/run';
import { loadEffectiveRecipe } from '@/lib/research/load';
import { evaluatePassRule } from '@/lib/research/pass-rules';
import type { McpUser } from './auth';

/**
 * GTM Engine tools for Claude (RESEARCH_ENGINE.md "MCP tools for Claude"). Every tool checks the caller's role.
 * No tool can send anything externally: drafts go to the Inbox for a named human.
 */
type Res = { content: { type: 'text'; text: string }[]; isError?: boolean };
const ok = (data: unknown): Res => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const err = (msg: string): Res => ({ content: [{ type: 'text', text: msg }], isError: true });

export function buildMcpServer(db: SupabaseClient, user: McpUser) {
  const server = new McpServer({ name: 'gtm-engine', version: '0.1.0' });
  const member = can.isMember(user.roles);
  const operator = can.operate(user.roles);
  const guard = (allowed: boolean, what: string) => (allowed ? null : err(`Your role (${user.roles.join(', ')}) cannot ${what}.`));
  const event = (kind: string, ref: { table: string; id: string } | null, data: Record<string, unknown>) =>
    db.from('events').insert({ actor: 'claude', kind, ref_table: ref?.table ?? null, ref_id: ref?.id ?? null, data: { ...data, user_id: user.id, via: 'mcp' } });
  const canSeeDeals = (rs: Role[]) => rs.some((r) => ['admin', 'manager', 'campaigns', 'leadership'].includes(r));

  server.registerTool('list_campaigns', {
    title: 'List campaigns',
    description: 'Campaigns with their Offer › Campaign › Sub-campaign breadcrumb and status. Use the id with get_research_recipe.',
    inputSchema: {},
  }, async () => {
    const denied = guard(member, 'read campaigns'); if (denied) return denied;
    const [{ data: c }, { data: o }] = await Promise.all([db.from('campaigns').select('id, name, status, offer_id, parent_campaign_id'), db.from('offers').select('id, name')]);
    return ok((c ?? []).map((x) => ({ id: x.id, breadcrumb: [o?.find((y) => y.id === x.offer_id)?.name, c?.find((p) => p.id === x.parent_campaign_id)?.name, x.name].filter(Boolean).join(' › '), status: x.status })));
  });

  server.registerTool('search_accounts', {
    title: 'Search accounts',
    description: 'Find CRM accounts by name or domain, lifecycle (Target, Engaged, Current client, ...), or campaign. Returns up to 25.',
    inputSchema: { query: z.string().optional(), lifecycle: z.string().optional(), campaign_id: z.string().uuid().optional(), with_live_signal: z.boolean().optional() },
  }, async ({ query, lifecycle, campaign_id, with_live_signal }) => {
    const denied = guard(member, 'search accounts'); if (denied) return denied;
    let q = db.from('accounts').select('id, name, domain, industry, employees, region, lifecycle').limit(25);
    if (query) q = q.or(`name.ilike.%${query.replace(/[,()]/g, '')}%,domain.ilike.%${query.replace(/[,()]/g, '')}%`);
    if (lifecycle) q = q.eq('lifecycle', lifecycle);
    if (campaign_id) {
      const { data: ca } = await db.from('campaign_accounts').select('account_id').eq('campaign_id', campaign_id);
      q = q.in('id', (ca ?? []).map((r) => r.account_id));
    }
    let { data } = await q;
    if (with_live_signal && data?.length) {
      const { data: s } = await db.from('signals').select('account_id').in('account_id', data.map((a) => a.id)).gte('detected_at', new Date(Date.now() - 60 * 864e5).toISOString());
      const has = new Set((s ?? []).map((x) => x.account_id));
      data = data.filter((a) => has.has(a.id));
    }
    return ok(data ?? []);
  });

  server.registerTool('get_account', {
    title: 'Get account',
    description: 'Account record with lifecycle, locks, research answers (with quotes and sources), signals, people and recent timeline.',
    inputSchema: { account_id: z.string().uuid().optional(), domain: z.string().optional() },
  }, async ({ account_id, domain }) => {
    const denied = guard(member, 'read accounts'); if (denied) return denied;
    if (!account_id && !domain) return err('Give account_id or domain.');
    const { data: a } = await (account_id ? db.from('accounts').select('*').eq('id', account_id) : db.from('accounts').select('*').eq('domain', domain!.toLowerCase())).maybeSingle();
    if (!a) return err('Account not found.');
    const [locks, answers, signals, people, acts, deals] = await Promise.all([
      db.from('account_locks').select('lock_type, held_by, until').eq('account_id', a.id),
      db.from('research_answers').select('question_key, value, quote, source_url, confidence, author, retrieved_at, campaign_id').eq('account_id', a.id),
      db.from('signals').select('id, kind, summary, source_url, detected_at, status').eq('account_id', a.id).order('detected_at', { ascending: false }).limit(10),
      db.from('people').select('id, full_name, title, committee_role, email_status, status').eq('account_id', a.id),
      db.from('activities').select('kind, direction, summary, occurred_at').eq('account_id', a.id).order('occurred_at', { ascending: false }).limit(10),
      canSeeDeals(user.roles) ? db.from('deals').select('name, stage, value_usd, next_step').eq('account_id', a.id) : Promise.resolve({ data: null }),
    ]);
    const { revenue_usd, ...rest } = a;
    return ok({ ...rest, revenue_usd, locks: locks.data, research_answers: answers.data, signals: signals.data, people: people.data, timeline: acts.data, ...(deals.data ? { deals: deals.data } : {}) });
  });

  server.registerTool('get_research_recipe', {
    title: 'Get research recipe',
    description: 'Effective research recipe for a campaign or sub-campaign (offer › campaign › sub-campaign merged): questions, sources, pass rules, ICP overrides. Answer every question with a quote and source URL, then call save_research_answers.',
    inputSchema: { campaign_id: z.string().uuid() },
  }, async ({ campaign_id }) => {
    const denied = guard(member, 'read recipes'); if (denied) return denied;
    const { chain, recipe } = await loadEffectiveRecipe(db, campaign_id);
    return ok({ breadcrumb: chain.breadcrumb.join(' › '), icp: recipe.overrides, questions: recipe.questions.map((q) => ({ key: q.key, question: q.question, answer_type: q.answer_type, enum_values: q.enum_values, pass_rule: q.pass_rule, instruction: q.extraction_instruction, stage: q.stage, optional: q.optional })) });
  });

  server.registerTool('add_account_to_campaign', {
    title: 'Add account to campaign',
    description: 'Create the account if needed (by domain) and add it to a campaign so it can be researched. Blocked for client, partner and referral locks.',
    inputSchema: { campaign_id: z.string().uuid(), domain: z.string().min(3), name: z.string().min(1), industry: z.string().optional(), employees: z.number().int().optional(), country: z.string().optional() },
  }, async ({ campaign_id, domain, name, industry, employees, country }) => {
    const denied = guard(operator, 'add accounts'); if (denied) return denied;
    const d = domain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    let { data: a } = await db.from('accounts').select('id, account_locks(lock_type, until)').eq('domain', d).maybeSingle();
    const locks = ([] as { lock_type: string; until: string | null }[]).concat((a?.account_locks ?? []) as never);
    const lock = locks.find((l) => l.lock_type !== 'none' && (!l.until || new Date(l.until) > new Date()));
    if (lock) return err(`Blocked: account has a ${lock.lock_type} lock.`);
    if (!a) {
      const us = /united states|^us$|usa/i.test(country ?? '');
      const ins = await db.from('accounts').insert({ name, domain: d, industry: industry ?? null, employees: employees ?? null, country: country ?? null, region: us ? 'US' : country ?? null, source: 'claude', lifecycle: 'Target' }).select('id').single();
      if (ins.error) return err(ins.error.message);
      a = { id: ins.data.id, account_locks: [] };
    }
    await db.from('campaign_accounts').upsert({ campaign_id, account_id: a.id, status: 'queued', stage_reached: -1 }, { onConflict: 'campaign_id,account_id', ignoreDuplicates: true });
    await event('campaign.accounts_added', { table: 'accounts', id: a.id }, { campaign_id });
    return ok({ account_id: a.id, domain: d });
  });

  server.registerTool('save_research_answers', {
    title: 'Save research answers',
    description: 'Write research answers to the CRM, marked "by Claude". Every answer other than Unknown needs an exact quote and its public source URL. Human overrides are never overwritten. Then the account is checked against the pass rules and gates.',
    inputSchema: {
      account_id: z.string().uuid(),
      campaign_id: z.string().uuid(),
      answers: z.array(z.object({ key: z.string(), value: z.string(), quote: z.string().nullable().optional(), source_url: z.string().url().nullable().optional(), confidence: z.number().int().min(0).max(100) })).min(1),
    },
  }, async ({ account_id, campaign_id, answers }) => {
    const denied = guard(operator, 'save research'); if (denied) return denied;
    const { recipe, chain } = await loadEffectiveRecipe(db, campaign_id);
    const { data: overridden } = await db.from('research_answers').select('question_key').eq('account_id', account_id).eq('campaign_id', campaign_id).not('overridden_by', 'is', null);
    const skip = new Set((overridden ?? []).map((r) => r.question_key));
    const rejected: string[] = [];
    const rows = [];
    for (const a of answers) {
      const q = recipe.questions.find((x) => x.key === a.key);
      if (!q) { rejected.push(`${a.key}: not in the recipe`); continue; }
      if (skip.has(a.key)) { rejected.push(`${a.key}: a person overrode this answer; not changed`); continue; }
      const unknown = /^unknown$/i.test(a.value);
      if (!unknown && (!a.quote || !a.source_url || !/^https?:\/\//.test(a.source_url))) { rejected.push(`${a.key}: needs a quote and a public source URL`); continue; }
      rows.push({
        account_id, campaign_id, question_key: a.key, value: unknown ? 'Unknown' : a.value, quote: unknown ? null : a.quote, source_url: unknown ? null : a.source_url,
        confidence: unknown ? 0 : a.confidence, status: a.confidence < 60 && !unknown ? 'draft' : 'active', author: 'claude',
        retrieved_at: new Date().toISOString(), expires_at: new Date(Date.now() + q.ttl_days * 864e5).toISOString(), cost: { via: 'claude_mcp', api_cost_usd: 0 },
        overridden_by: null, reviewed_by: null,
      });
    }
    if (rows.length) {
      const { error } = await db.from('research_answers').upsert(rows, { onConflict: 'account_id,campaign_id,question_key' });
      if (error) return err(error.message);
    }
    // Pass rules over all answers now stored for this account and campaign.
    const { data: all } = await db.from('research_answers').select('question_key, value').eq('account_id', account_id).eq('campaign_id', campaign_id);
    const fails = recipe.questions.filter((q) => q.stage >= 1).map((q) => ({ q, r: evaluatePassRule(q, all?.find((x) => x.question_key === q.key)?.value ?? null) })).filter((x) => x.q.pass_rule && !x.r.pass);
    const answeredAll = recipe.questions.filter((q) => q.stage >= 1 && !q.optional).every((q) => all?.some((x) => x.question_key === q.key));
    const status = fails.length ? 'failed' : answeredAll ? 'passed' : 'researching';
    await db.from('campaign_accounts').upsert({ campaign_id, account_id, status, stage_reached: answeredAll || fails.length ? 2 : 1, stop_reason: fails.length ? `${fails[0].q.question} ${fails[0].r.reason}` : null }, { onConflict: 'campaign_id,account_id' });
    const gates = await runAndSaveGates(db, campaign_id, account_id, { recipe, mailboxId: chain.campaign.sender_mailbox_id });
    await event('research.saved_by_claude', { table: 'accounts', id: account_id }, { campaign_id, saved: rows.length, rejected: rejected.length });
    return ok({ saved: rows.length, rejected, account_status: status, gates: gates.map((g) => `${g.gate} ${g.name}: ${g.result} (${g.reason})`) });
  });

  server.registerTool('list_proof_items', {
    title: 'List proof items',
    description: 'Active proof items for an offer, with naming rules. Use only these numbers in drafts, and refer to the client only by anon_descriptor unless naming is "named".',
    inputSchema: { offer: z.string().optional().describe('Offer name, e.g. "OutSystems and Legacy Exit"') },
  }, async ({ offer }) => {
    const denied = guard(member, 'read proof'); if (denied) return denied;
    let q = db.from('proof_items').select('code, result_text, metric, baseline, anon_descriptor, client_name, naming, source_url, expires_at, offers(name)').eq('status', 'active').neq('naming', 'internal_only');
    if (offer) {
      const { data: o } = await db.from('offers').select('id').ilike('name', `%${offer}%`);
      q = q.in('offer_id', (o ?? []).map((x) => x.id));
    }
    const { data } = await q;
    return ok((data ?? []).map(({ client_name, ...p }) => ({ ...p, ...(p.naming === 'named' ? { client_name } : {}) })));
  });

  server.registerTool('create_draft', {
    title: 'Create draft',
    description: 'Create an email draft for a contact. It goes to the Inbox and through the same guards as any other draft; a named human approves it. This tool never sends. Cite every claim with a proof code or a signal id.',
    inputSchema: {
      campaign_id: z.string().uuid(), account_id: z.string().uuid(), person_id: z.string().uuid(),
      subject: z.string().min(3).max(120), body: z.string().min(20).max(4000), angle: z.string().optional(),
      claims: z.array(z.object({ text: z.string(), proof_code: z.string().optional(), signal_id: z.string().uuid().optional(), source_url: z.string().url().optional() })).default([]),
    },
  }, async (a) => {
    const denied = guard(operator, 'create drafts'); if (denied) return denied;
    const r = await storeExternalDraft(db, { campaignId: a.campaign_id, accountId: a.account_id, personId: a.person_id, subject: a.subject, body: a.body, angle: a.angle ?? null, claims: a.claims.map((c) => ({ text: c.text, proofCode: c.proof_code, signalId: c.signal_id, sourceUrl: c.source_url })), authorKind: 'claude', authorUserId: user.id });
    const failed = r.guards.filter((g) => g.result === 'fail');
    return ok({ artifact_id: r.artifactId, inbox: `/inbox?item=${r.artifactId}`, guards_failed: failed.map((g) => `${g.guard}: ${g.detail}`), note: 'Waiting for approval in the Inbox. Nothing was sent.' });
  });

  server.registerTool('log_note', {
    title: 'Log note',
    description: 'Add a note to an account timeline (marked as written via Claude).',
    inputSchema: { account_id: z.string().uuid(), text: z.string().min(2).max(2000) },
  }, async ({ account_id, text }) => {
    const denied = guard(operator || user.roles.includes('seller'), 'write notes'); if (denied) return denied;
    const { error } = await db.from('activities').insert({ account_id, kind: 'note', direction: 'internal', summary: text, author: `claude:${user.id}`, source_ref: 'mcp' });
    if (error) return err(error.message);
    await event('note.logged', { table: 'accounts', id: account_id }, {});
    return ok('Note added.');
  });

  return server;
}
