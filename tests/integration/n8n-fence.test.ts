/**
 * Integration test: the real-data fence against the local database and PostgREST (PHASE_N8N_BRIDGE.md section 3.3).
 * - runGuards writes `llm_judge = warn` with the fence text for an n8n artifact and makes no Gemini request, even with
 *   a GEMINI_API_KEY set; deterministic guards still run.
 * - Ask's read layer hides the n8n account through the real `real_data` computed field.
 * Run: npm run test:integration (needs `npm run db:start`). Synthetic `.example` data only.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { readDb } from '../../lib/ask/read-db';
import { platformSource } from '../../lib/ask/sources/platform';
import type { AskCtx } from '../../lib/ask/sources/types';
import { runGuards } from '../../lib/guards/run';
import { JUDGE_SKIPPED_DETAIL } from '../../lib/integrations/n8n/fence';

process.loadEnvFile?.('.env.local');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const ids: { accounts: string[] } = { accounts: [] };
const geminiCalls: string[] = [];
const realFetch = globalThis.fetch;
const savedEnv = { key: process.env.GEMINI_API_KEY, paid: process.env.GEMINI_PAID };

async function makeDraft(domain: string, real: boolean) {
  const { data: a, error } = await db.from('accounts').insert({ name: `Fence Int ${domain}`, domain, country: 'United States', region: 'US', source: real ? 'n8n' : 'manual', external_ref: real ? domain : null, is_synthetic: !real }).select('id').single();
  if (error) throw error;
  ids.accounts.push(a.id);
  const { data: p } = await db.from('people').insert({ account_id: a.id, full_name: 'Fence Person', email: `fence@${domain}`, email_status: 'verified' }).select('id').single();
  const { data: art } = await db.from('artifacts').insert({ kind: 'email', account_id: a.id, person_id: p!.id, sequence_step: 1, status: 'pending_approval', author_kind: real ? 'automation' : 'user', external_ref: real ? `${domain}:1` : null }).select('id').single();
  const { data: v } = await db.from('artifact_versions').insert({ artifact_id: art!.id, version: 1, subject: 'hello', body: 'Hi there.\n\n--\nfooter' }).select('id').single();
  return { accountId: a.id as string, artifactId: art!.id as string, versionId: v!.id as string };
}

before(() => {
  process.env.GEMINI_API_KEY = 'test-not-a-real-key';
  delete process.env.GEMINI_PAID;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (/generativelanguage|googleapis|aiplatform/.test(url)) geminiCalls.push(url);
    return realFetch(input, init);
  }) as typeof fetch;
});
after(async () => {
  globalThis.fetch = realFetch;
  process.env.GEMINI_API_KEY = savedEnv.key;
  if (savedEnv.key === undefined) delete process.env.GEMINI_API_KEY;
  if (savedEnv.paid !== undefined) process.env.GEMINI_PAID = savedEnv.paid;
  if (ids.accounts.length) await db.from('accounts').delete().in('id', ids.accounts);
});

test('runGuards skips the AI judge for n8n artifacts, records why, and calls no Gemini endpoint', async () => {
  const real = await makeDraft('fence-int-real.example', true);
  const results = await runGuards(db, real.artifactId, real.versionId, 'draft');
  const judge = results.find((r) => r.guard === 'llm_judge');
  assert.deepEqual(judge, { guard: 'llm_judge', result: 'warn', detail: JUDGE_SKIPPED_DETAIL });
  assert.ok(results.some((r) => r.guard === 'proof_lock') && results.some((r) => r.guard === 'region_policy'), 'deterministic guards still ran');
  const { data: rows } = await db.from('guard_runs').select('guard, result, detail').eq('artifact_version_id', real.versionId).eq('guard', 'llm_judge');
  assert.deepEqual(rows, [{ guard: 'llm_judge', result: 'warn', detail: JUDGE_SKIPPED_DETAIL }]);
  assert.deepEqual(geminiCalls, []);
});

test('a synthetic artifact is not fenced (control), and GEMINI_PAID=true lifts the fence', async () => {
  const syn = await makeDraft('fence-int-syn.example', false);
  const r1 = await runGuards(db, syn.artifactId, syn.versionId, 'draft', { llm: null });
  assert.notEqual(r1.find((r) => r.guard === 'llm_judge')?.detail, JUDGE_SKIPPED_DETAIL);
  const real = await makeDraft('fence-int-paid.example', true);
  process.env.GEMINI_PAID = 'true';
  try {
    const r2 = await runGuards(db, real.artifactId, real.versionId, 'draft', { llm: null });
    assert.notEqual(r2.find((r) => r.guard === 'llm_judge')?.detail, JUDGE_SKIPPED_DETAIL);
  } finally {
    delete process.env.GEMINI_PAID;
  }
});

test('Ask read layer: the real PostgREST hides the n8n account unless GEMINI_PAID=true', async () => {
  await makeDraft('fence-int-ask.example', true);
  const search = platformSource.tools.find((t) => t.name === 'search_accounts')!;
  const ctx = (env: Record<string, string>) => ({ user: { id: 'u', email: 'op@indexnine.example', roles: ['campaigns'] }, db: readDb(db, env), env, path: '/' }) as unknown as AskCtx;
  const fenced = await search.run(ctx({}), search.input.parse({ query: 'fence-int-ask' }) as Record<string, unknown>);
  assert.equal(fenced.length, 0);
  const paid = await search.run(ctx({ GEMINI_PAID: 'true' }), search.input.parse({ query: 'fence-int-ask' }) as Record<string, unknown>);
  assert.equal(paid.length, 1);
});
