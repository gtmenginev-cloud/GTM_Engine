/**
 * Integration test: the real stage runner against the local database, with MOCK fixture web and LLM providers.
 * Run: npm run test:integration (needs `npm run db:start`).
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { runAccountResearch } from '../../lib/research/runner';
import { FixtureLLM, FixtureWeb } from '../fixtures/providers';

process.loadEnvFile?.('.env.local');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
let campaignId = '';
const created: string[] = [];

async function makeAccount(name: string, domain: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await db.from('accounts').insert({ name, domain, industry: 'FinTech', employees: 220, region: 'US-East', country: 'United States', revenue_usd: 140_000_000, revenue_source_kind: 'public', revenue_source_url: `https://${domain}/investors`, technologies: [], lifecycle: 'Target', source: 'test', is_synthetic: true, ...extra }).select('id').single();
  if (error) throw error;
  created.push(data.id);
  return data.id as string;
}
const spendFor = async (accountId: string) => (await db.from('spend_ledger').select('units, detail').eq('account_id', accountId)).data ?? [];

before(async () => {
  const { data } = await db.from('campaigns').select('id').eq('name', 'FinTech wave 3').single();
  campaignId = data!.id;
  await db.from('system_state').update({ kill_switch: false, jobs_paused: false }).eq('singleton', true);
});
after(async () => {
  await db.from('spend_ledger').delete().in('account_id', created);
  await db.from('accounts').delete().in('id', created);
});

const CAREERS_OS = 'We are hiring an OutSystems Tech Lead to help modernise our lending apps, which run on OutSystems today.';
const goodLLM = () =>
  new FixtureLLM((prompt) => {
    if (prompt.includes('key: runs_outsystems')) {
      const has = prompt.includes('OutSystems Tech Lead');
      const url = prompt.match(/url="(https:\/\/[^"]*careers[^"]*)"/)?.[1] ?? null;
      return { answers: [{ key: 'runs_outsystems', value: has ? 'Confirmed' : 'No', quote: has ? CAREERS_OS : null, source_url: has ? url : null, confidence: has ? 92 : 10 }], signals: [] };
    }
    return {
      answers: [
        { key: 'app_estate_size', value: 'About 40 apps', quote: 'about 40 internal apps', source_url: 'https://news.example/okapi', confidence: 70 },
        { key: 'licence_renewal', value: 'Unknown', quote: null, source_url: null, confidence: 0 },
        { key: 'revenue_public', value: '140000000', quote: 'revenue of $140 million', source_url: 'https://news.example/okapi', confidence: 85 },
        { key: 'migration_intent', value: 'Strong', quote: 'hiring Java engineers for a cloud migration', source_url: 'https://news.example/okapi', confidence: 80 },
        { key: 'payments_stack', value: 'Invented Stack', quote: 'this sentence is not on the page', source_url: 'https://news.example/okapi', confidence: 90 },
        { key: 'compliance_pressure', value: 'Yes', quote: 'SOC 2', source_url: 'https://not-a-source.example', confidence: 90 },
      ],
      signals: [{ kind: 'job_post', summary: 'Hiring Java engineers for a cloud migration', source_url: 'https://news.example/okapi', date: new Date().toISOString().slice(0, 10) }],
    };
  });

test('IT services account stops at stage 0 and spends nothing', async () => {
  const id = await makeAccount('Test Infotech', 'test-infotech.example', { industry: 'IT services' });
  const web = new FixtureWeb({ db, campaignId, accountId: id }, {});
  const r = await runAccountResearch(db, { campaignId, accountId: id }, { llm: goodLLM(), web });
  assert.equal(r.status, 'stopped');
  assert.equal(r.stageReached, 0);
  assert.match(r.reason!, /IT services firm/);
  assert.equal(web.calls.length, 0);
  assert.equal((await spendFor(id)).length, 0);
});

test('partner-locked account stops at stage 0 with the lock reason', async () => {
  const id = await makeAccount('Test Partnered', 'test-partnered.example');
  await db.from('account_locks').insert({ account_id: id, lock_type: 'partner', held_by: 'Fictional partner', until: '2027-02-28T00:00:00Z' });
  const r = await runAccountResearch(db, { campaignId, accountId: id }, { llm: goodLLM(), web: new FixtureWeb({ db, campaignId, accountId: id }, {}) });
  assert.equal(r.status, 'stopped');
  assert.match(r.reason!, /Partner-owned until 28 Feb 2027/);
});

test('no OutSystems evidence stops at stage 1: no stage-2 credits in spend_ledger', async () => {
  const d = 'test-nolowcode.example';
  const id = await makeAccount('Test NoLowcode', d);
  const web = new FixtureWeb({ db, campaignId, accountId: id }, { [d]: { links: [`https://${d}/`, `https://${d}/careers`], pages: { [`https://${d}/careers`]: 'We are hiring React and Go engineers.' } } });
  const r = await runAccountResearch(db, { campaignId, accountId: id }, { llm: goodLLM(), web });
  assert.equal(r.status, 'stopped');
  assert.equal(r.stageReached, 1);
  const spend = await spendFor(id);
  // Stage 1 only: map (1) + careers scrape (1) + one search (2). Stage 2 would add news searches and scrapes.
  assert.equal(spend.reduce((s, x) => s + Number(x.units), 0), 4);
  assert.ok(!spend.some((x) => /annual revenue|cloud migration|applications modules/.test(x.detail ?? '')), 'no stage-2 searches');
});

test('good fit passes all stages; answers are grounded; signal saved', async () => {
  const d = 'test-okapi.example';
  const id = await makeAccount('Test Okapi Lending', d);
  const web = new FixtureWeb({ db, campaignId, accountId: id }, {
    [d]: {
      links: [`https://${d}/`, `https://${d}/careers`, `https://${d}/blog`],
      pages: { [`https://${d}/careers`]: CAREERS_OS, [`https://${d}/blog`]: 'Engineering blog.', 'https://news.example/okapi': 'Test Okapi Lending, with revenue of $140 million, runs about 40 internal apps and is hiring Java engineers for a cloud migration.' },
      search: { 'annual revenue': [{ url: 'https://news.example/okapi', title: 'Okapi news', snippet: 'revenue of $140 million', date: null, source: 'web' }] },
    },
  });
  const r = await runAccountResearch(db, { campaignId, accountId: id }, { llm: goodLLM(), web });
  assert.equal(r.status, 'passed', r.reason ?? '');
  const { data: ans } = await db.from('research_answers').select('question_key, value, quote, source_url, confidence, status').eq('account_id', id);
  const by = Object.fromEntries((ans ?? []).map((a) => [a.question_key, a]));
  assert.equal(by.runs_outsystems.value, 'Confirmed');
  assert.equal(by.runs_outsystems.quote, CAREERS_OS);
  assert.match(by.runs_outsystems.source_url, /careers/);
  assert.ok(by.payments_stack.confidence <= 40, 'quote not on page → confidence capped');
  assert.equal(by.payments_stack.status, 'draft', 'low confidence needs review');
  assert.equal(by.compliance_pressure.value, 'Unknown', 'URL not among sources → Unknown');
  const { count } = await db.from('signals').select('id', { count: 'exact', head: true }).eq('account_id', id);
  assert.equal(count, 1);

  // Cached: a second run does not call the web again.
  const web2 = new FixtureWeb({ db, campaignId, accountId: id }, {});
  const r2 = await runAccountResearch(db, { campaignId, accountId: id }, { llm: goodLLM(), web: web2 });
  assert.equal(r2.status, 'passed');
  assert.ok(web2.calls.every((c) => c.kind !== 'search' || !/OutSystems jobs/.test(c.arg)), 'stage 1 not re-researched');
});

test('budget exceeded pauses jobs and writes an admin alert', async () => {
  const d = 'test-budget.example';
  const id = await makeAccount('Test Budget', d);
  const { data: b } = await db.from('budgets').select('id, limit_units').eq('scope', 'month').eq('provider', 'firecrawl').single();
  await db.from('budgets').update({ limit_units: 0 }).eq('id', b!.id);
  try {
    await assert.rejects(runAccountResearch(db, { campaignId, accountId: id }, { llm: goodLLM(), web: new FixtureWeb({ db, campaignId, accountId: id }, { [d]: { links: [`https://${d}/careers`], pages: {} } }) }), /budget/);
    const { data: st } = await db.from('system_state').select('jobs_paused').single();
    assert.equal(st!.jobs_paused, true);
    const { count } = await db.from('events').select('id', { count: 'exact', head: true }).eq('kind', 'budget.exceeded');
    assert.ok((count ?? 0) >= 1);
  } finally {
    await db.from('budgets').update({ limit_units: b!.limit_units }).eq('id', b!.id);
    await db.from('system_state').update({ jobs_paused: false, jobs_paused_reason: null }).eq('singleton', true);
  }
});
