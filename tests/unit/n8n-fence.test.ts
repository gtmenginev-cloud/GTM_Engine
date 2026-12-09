/**
 * Real-data fence for Ask (PHASE_N8N_BRIDGE.md section 3.3, D65): an n8n account and its draft are invisible to the
 * real Ask platform tools unless GEMINI_PAID=true. The tools run through the real `readDb` and a real supabase-js
 * client whose fetch is a small fake PostgREST that applies `real_data` filters (top level and embedded) the way
 * PostgREST does. Filters the fake does not understand are ignored, so it can only return MORE rows than the real
 * server: a row missing here is missing because of the fence. Synthetic `.example` data only.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { checkSelect, readDb } from '../../lib/ask/read-db';
import { platformSource } from '../../lib/ask/sources/platform';
import type { AskCtx } from '../../lib/ask/sources/types';
import { FENCED_TABLES, JUDGE_SKIPPED_DETAIL, geminiPaid } from '../../lib/integrations/n8n/fence';

type Row = Record<string, unknown>;
const SYN = '00000000-0000-4000-8000-00000000c001';
const REAL = '00000000-0000-4000-8000-00000000c002';
const SYN_ART = '00000000-0000-4000-8000-00000000c011';
const REAL_ART = '00000000-0000-4000-8000-00000000c012';
const REAL_NAME = 'Fenced Prospect Co';
const REAL_EMAIL = 'real.person@fenced-prospect.example';

const acc = (id: string, name: string, real: boolean) => ({ id, name, domain: `${name.toLowerCase().replace(/\s+/g, '-')}.example`, industry: 'logistics', employees: 500, region: 'US', country: 'United States', lifecycle: 'Target', tier: null, source: real ? 'n8n' : 'seed', revenue_usd: null, technologies: [], real_data: real });
const art = (id: string, accountRow: Row, real: boolean) => ({ id, kind: 'email', cohort: 'Vendor displacement · step 1 (n8n)', status: 'pending_approval', sequence_step: 1, current_version: 1, account_id: accountRow.id, accounts: { name: accountRow.name, real_data: real }, campaigns: { name: 'Vendor displacement' }, real_data: real });

function store(): Record<string, Row[]> {
  const a1 = acc(SYN, 'Synthetic Haulage', false);
  const a2 = acc(REAL, REAL_NAME, true);
  return {
    accounts: [a1, a2],
    people: [
      { id: 'p1', account_id: SYN, full_name: 'Sam Synthetic', title: 'COO', email: 'sam@synthetic-haulage.example', email_status: 'verified', committee_role: 'champion', status: 'active', seniority: null, accounts: { name: a1.name, real_data: false }, real_data: false },
      { id: 'p2', account_id: REAL, full_name: 'Riley Real', title: 'CFO', email: REAL_EMAIL, email_status: 'verified', committee_role: 'economic_buyer', status: 'active', seniority: null, accounts: { name: a2.name, real_data: true }, real_data: true },
    ],
    artifacts: [art(SYN_ART, a1, false), art(REAL_ART, a2, true)],
    approvals: [
      { id: 'ap1', artifact_id: SYN_ART, approver_user_id: 'u', created_at: '2026-12-09T10:00:00Z', state: 'pending', artifacts: art(SYN_ART, a1, false), real_data: false },
      { id: 'ap2', artifact_id: REAL_ART, approver_user_id: 'u', created_at: '2026-12-09T10:00:00Z', state: 'pending', artifacts: art(REAL_ART, a2, true), real_data: true },
    ],
    artifact_versions: [
      { id: 'v1', artifact_id: SYN_ART, version: 1, subject: 'synthetic subject', body: 'synthetic body', confidence: null, real_data: false },
      { id: 'v2', artifact_id: REAL_ART, version: 1, subject: 'the dealer portal', body: `Hi Riley at ${REAL_NAME}`, confidence: null, real_data: true },
    ],
    guard_runs: [],
    citations: [],
    signals: [{ id: 's2', account_id: REAL, kind: 'news', summary: `${REAL_NAME} opened a hub`, source_url: null, confidence: 70, detected_at: '2026-12-09T10:00:00Z', expires_at: null, status: 'active', accounts: { name: REAL_NAME, real_data: true }, real_data: true }],
    research_answers: [
      { id: 'r1', account_id: SYN, campaign_id: null, question_key: 'platform', value: 'the yard app', quote: null, source_url: null, confidence: 80, retrieved_at: '2026-12-09T10:00:00Z', expires_at: null, status: 'active', accounts: { name: 'Synthetic Haulage', real_data: false }, real_data: false },
      { id: 'r2', account_id: SYN, campaign_id: null, question_key: 'incumbent_vendor', value: 'Vendor Probe Services', quote: null, source_url: null, confidence: 80, retrieved_at: '2026-12-09T10:00:00Z', expires_at: null, status: 'active', accounts: { name: 'Synthetic Haulage', real_data: false }, real_data: false },
    ],
  };
}

/** A tiny PostgREST: eq / neq / in on columns, at the top level or inside embeds ('a.b.col'). */
function fakePostgrest(data: Record<string, Row[]>, seen: string[]) {
  const matches = (row: Row | null, col: string, op: string, arg: string) => {
    if (!row || typeof row !== 'object') return true;
    if (!(col in row)) return true; // unknown to the fake: ignore (returns more, never fewer)
    const v = String(row[col]);
    if (op === 'eq') return v === arg;
    if (op === 'neq') return v !== arg;
    if (op === 'in') return arg.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(v);
    return true;
  };
  const strip = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(strip);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'real_data').map(([k, v]) => [k, strip(v)]));
    return x;
  };
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    seen.push(decodeURIComponent(url.search));
    const table = url.pathname.split('/').pop()!;
    let rows: Row[] = structuredClone(data[table] ?? []);
    for (const [k, raw] of url.searchParams) {
      const m = /^(eq|neq|in)\.(.*)$/s.exec(raw);
      if (!m || ['select', 'order', 'limit', 'offset', 'or'].includes(k)) continue;
      const parts = k.split('.');
      const col = parts.pop()!;
      if (!parts.length) { rows = rows.filter((r) => matches(r, col, m[1], m[2])); continue; }
      const walk = (node: Row, path: string[]) => {
        const [head, ...rest] = path;
        const child = node[head];
        if (rest.length) {
          if (Array.isArray(child)) child.forEach((c) => walk(c as Row, rest));
          else if (child && typeof child === 'object') walk(child as Row, rest);
          return;
        }
        if (Array.isArray(child)) node[head] = child.filter((c) => matches(c as Row, col, m[1], m[2]));
        else if (child && typeof child === 'object' && !matches(child as Row, col, m[1], m[2])) node[head] = null;
      };
      rows.forEach((r) => walk(r, parts));
    }
    const single = new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object');
    const headers = { 'content-type': 'application/json', 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` };
    return new Response(JSON.stringify(strip(single ? rows[0] ?? null : rows)), { status: 200, headers });
  };
}

function askCtx(env: Record<string, string>) {
  const seen: string[] = [];
  const client = createClient('http://fake-postgrest.example', 'test-key', { auth: { persistSession: false }, global: { fetch: fakePostgrest(store(), seen) } });
  const ctx = { user: { id: 'u', email: 'op@indexnine.example', roles: ['campaigns'] }, db: readDb(client, env), env, path: '/' } as unknown as AskCtx;
  return { ctx, seen };
}
const tool = (name: string) => platformSource.tools.find((t) => t.name === name)!;
async function run(ctx: AskCtx, name: string, input: Record<string, unknown> = {}) {
  const t = tool(name);
  return t.run(ctx, t.input.parse(input) as Record<string, unknown>);
}
const everything = async (ctx: AskCtx) => JSON.stringify([
  await run(ctx, 'search_accounts'),
  await run(ctx, 'get_account', { account_id: REAL }),
  await run(ctx, 'search_people', {}),
  await run(ctx, 'list_inbox_requests'),
  await run(ctx, 'get_draft', { artifact_id: REAL_ART }),
  await run(ctx, 'list_signals'),
]);

test('GEMINI_PAID is a declaration that must be exactly "true"', () => {
  assert.equal(geminiPaid({}), false);
  assert.equal(geminiPaid({ GEMINI_PAID: '1' }), false);
  assert.equal(geminiPaid({ GEMINI_PAID: 'TRUE' }), false);
  assert.equal(geminiPaid({ GEMINI_PAID: 'true' }), true);
});

test('without GEMINI_PAID=true an n8n account, its person and its draft are invisible to Ask tools', async () => {
  const { ctx, seen } = askCtx({});
  const out = await everything(ctx);
  assert.doesNotMatch(out, new RegExp(REAL_NAME));
  assert.doesNotMatch(out, new RegExp(REAL_EMAIL));
  assert.doesNotMatch(out, /Riley Real/);
  assert.doesNotMatch(out, new RegExp(REAL_ART));
  assert.match(out, /Synthetic Haulage/, 'synthetic rows are still visible');
  assert.deepEqual(await run(ctx, 'get_draft', { artifact_id: REAL_ART }), []);
  // The read layer filtered every fenced table it read, embeds included.
  assert.ok(seen.some((s) => s.includes('real_data=eq.false')));
  assert.ok(seen.some((s) => s.includes('artifacts.real_data=eq.false') && s.includes('artifacts.accounts.real_data=eq.false')));
});

test('with GEMINI_PAID=true the same tools see the n8n rows (so the fence, not the fixture, hid them)', async () => {
  const { ctx, seen } = askCtx({ GEMINI_PAID: 'true' });
  const out = await everything(ctx);
  assert.match(out, new RegExp(REAL_NAME));
  assert.match(out, new RegExp(REAL_ART));
  assert.ok(!seen.some((s) => s.includes('real_data=')));
});

test('the incumbent vendor is never readable by Ask, even with GEMINI_PAID=true', async () => {
  for (const env of [{}, { GEMINI_PAID: 'true' }] as Record<string, string>[]) {
    const { ctx } = askCtx(env);
    const out = JSON.stringify(await run(ctx, 'list_research_answers', { account_id: SYN }));
    assert.match(out, /the yard app/);
    assert.doesNotMatch(out, /Vendor Probe Services|incumbent_vendor/);
  }
});

test('every fenced table is readable only through the fence; external refs and notes are not readable at all', () => {
  for (const t of FENCED_TABLES) assert.doesNotThrow(() => checkSelect(t, 'id'), t);
  assert.throws(() => checkSelect('accounts', 'id, external_ref'));
  assert.throws(() => checkSelect('artifacts', 'id, external_notes'));
  assert.throws(() => checkSelect('accounts', 'id, real_data'));
  assert.deepEqual(checkSelect('approvals', 'id, artifacts(kind, accounts(name))').map((r) => r.path), ['', 'artifacts', 'artifacts.accounts']);
});

test('the judge-skip guard text is the one the spec asks for', () => {
  assert.equal(JUDGE_SKIPPED_DETAIL, 'AI judge skipped: real prospect data, free-tier Gemini');
});
