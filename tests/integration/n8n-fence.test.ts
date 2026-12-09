/**
 * Integration test: the real-data fence against the local database and PostgREST (PHASE_N8N_BRIDGE.md section 3.3).
 * - runGuards writes `llm_judge = warn` with the fence text for an n8n artifact and makes no Gemini request, even with
 *   a GEMINI_API_KEY set; deterministic guards still run.
 * - Ask's read layer hides the n8n account through the real `real_data` computed field.
 * - Campaign drafting, the research runner and reply classification never hand real data to a model.
 * Run: npm run test:integration (needs `npm run db:start`). Synthetic `.example` data only.
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { readDb } from '../../lib/ask/read-db';
import { platformSource } from '../../lib/ask/sources/platform';
import type { AskCtx } from '../../lib/ask/sources/types';
import { runGuards } from '../../lib/guards/run';
import { composeStep1 } from '../../lib/drafts/compose';
import { JUDGE_SKIPPED_DETAIL } from '../../lib/integrations/n8n/fence';
import { processIncoming } from '../../lib/pipeline/execute';
import { runAccountResearch } from '../../lib/research/runner';
import { FixtureLLM, FixtureWeb } from '../fixtures/providers';

process.loadEnvFile?.('.env.local');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const ids: { accounts: string[] } = { accounts: [] };
const geminiCalls: string[] = [];
const realFetch = globalThis.fetch;
const savedEnv = { key: process.env.GEMINI_API_KEY, paid: process.env.GEMINI_PAID };

async function makeDraft(domain: string, real: boolean) {
  const { data: a, error } = await db.from('accounts').insert({
    name: `Fence Int ${domain}`, domain, country: 'United States', region: 'US-East', industry: 'FinTech', employees: 220, revenue_usd: 140_000_000, revenue_source_kind: 'public',
    revenue_source_url: `https://${domain}/investors`, lifecycle: 'Target', source: real ? 'n8n' : 'manual', external_ref: real ? domain : null, is_synthetic: !real,
  }).select('id').single();
  if (error) throw error;
  ids.accounts.push(a.id);
  const { data: p } = await db.from('people').insert({ account_id: a.id, full_name: 'Fence Person', email: `fence@${domain}`, email_status: 'verified' }).select('id').single();
  const { data: art } = await db.from('artifacts').insert({ kind: 'email', account_id: a.id, person_id: p!.id, sequence_step: 1, status: 'pending_approval', author_kind: real ? 'automation' : 'user', external_ref: real ? `${domain}:1` : null }).select('id').single();
  const { data: v } = await db.from('artifact_versions').insert({ artifact_id: art!.id, version: 1, subject: 'hello', body: 'Hi there.\n\n--\nfooter' }).select('id').single();
  return { accountId: a.id as string, personId: p!.id as string, artifactId: art!.id as string, versionId: v!.id as string };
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
  if (ids.accounts.length) {
    // The reply case queues an n8n.feedback job (its artifact has an n8n external_ref); remove it with the rows.
    const { data: arts } = await db.from('artifacts').select('id').in('account_id', ids.accounts);
    if (arts?.length) await db.from('jobs').delete().eq('kind', 'n8n.feedback').in('payload->>artifactId', arts.map((a) => a.id));
    // people.account_id is `on delete set null`, so the test's people are removed explicitly.
    await db.from('people').delete().in('account_id', ids.accounts);
    const { error } = await db.from('accounts').delete().in('id', ids.accounts);
    if (error) throw new Error(`cleanup accounts: ${error.message}`);
  }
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

/** A model that fails the test if anything is sent to it. */
const forbiddenLLM = () => new FixtureLLM(() => assert.fail('real data reached the model'));

test('campaign drafting, research and reply classification keep real data away from the model', async () => {
  const real = await makeDraft('fence-int-paths.example', true);
  const { data: camp } = await db.from('campaigns').select('id').eq('name', 'OutSystems Exit · wave 3').single();
  await db.from('signals').insert({ account_id: real.accountId, kind: 'news', summary: 'Opened a hub', detected_at: new Date().toISOString(), status: 'active' });

  const composed = await composeStep1(db, { campaignId: camp!.id, accountId: real.accountId, personId: real.personId, authorUserId: null }, forbiddenLLM());
  assert.deepEqual(composed, { skipped: 'Real prospect data (n8n): not drafted with the free-tier Gemini' });

  const research = await runAccountResearch(db, { campaignId: camp!.id, accountId: real.accountId }, { llm: forbiddenLLM(), web: new FixtureWeb({ db, campaignId: camp!.id, accountId: real.accountId, jobId: null }, {}) });
  assert.equal(research.status, 'stopped');
  assert.match(research.reason ?? '', /Real prospect data \(n8n\)/);
  await db.from('campaign_accounts').delete().eq('account_id', real.accountId);

  const { data: touch } = await db.from('touches').insert({ artifact_id: real.artifactId, status: 'sent', sent_at: new Date().toISOString(), provider: 'mock', to_email: 'fence@fence-int-paths.example' }).select('id').single();
  const reply = await processIncoming(db, touch!.id, { providerMessageId: `fence-int-${Date.now()}`, from: 'fence@fence-int-paths.example', receivedAt: new Date().toISOString(), text: 'Thanks, noted on our side.' }, forbiddenLLM());
  assert.equal(reply.classification, null, 'no rule matched and the model was not asked');
  const rule = await processIncoming(db, touch!.id, { providerMessageId: `fence-int-rule-${Date.now()}`, from: 'fence@fence-int-paths.example', receivedAt: new Date().toISOString(), text: 'Please remove me from your list.' }, forbiddenLLM());
  assert.equal(rule.classification, 'unsubscribe', 'deterministic rules still run');
  await db.from('suppressions').delete().ilike('email', 'fence@fence-int-paths.example');
  assert.deepEqual(geminiCalls, []);
});
