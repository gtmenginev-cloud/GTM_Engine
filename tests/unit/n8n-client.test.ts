/** GTM Engine -> n8n webhooks and the feedback job (PHASE_N8N_BRIDGE.md sections 4.2 and 7), with a mocked fetch. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { N8nBadResponseError, N8nHttpError, N8nNotConfiguredError, N8nTimeoutError, n8nClient } from '../../lib/integrations/n8n/client';
import { sendN8nFeedback, sequenceKeyFromRef } from '../../lib/integrations/n8n/feedback';

const SECRET = 'webhook-secret-for-tests';
const env = { N8N_WEBHOOK_BASE_URL: 'https://n8n.example/webhook/', N8N_WEBHOOK_SECRET: SECRET };
type Call = { url: string; method: string; headers: Headers; body: unknown };
function fakeFetch(reply: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const c = { url: String(url), method: init?.method ?? 'GET', headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    return reply(c);
  }) as typeof fetch;
  return { f, calls };
}
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const counts = { total: 2, byStatus: { new: 1, done: 1 } };

test('each webhook: method, path, X-GTM-Secret header, JSON body, and the reply shape', async () => {
  const replies: Record<string, unknown> = {
    'POST /gtm/vendors': { accepted: 1, skippedExisting: ['Vendor Probe Services'] },
    'POST /gtm/run': { started: true, stage: '1c' },
    'GET /gtm/status': { tables: { vendors: counts, mentions: counts, accounts: counts, contacts: counts, sequences: counts }, lastRunAt: '2026-12-09T10:00:00Z' },
    'POST /gtm/feedback': { ok: true, matched: 1 },
  };
  const { f, calls } = fakeFetch((c) => ok(replies[`${c.method} ${new URL(c.url).pathname.replace('/webhook', '')}`]));
  const n8n = n8nClient({ env, fetch: f });
  assert.deepEqual(await n8n.addVendors([{ name: 'Vendor Probe Services', website: 'https://www.vendor-probe.example/', reviewUrls: '' }]), { accepted: 1, skippedExisting: ['Vendor Probe Services'] });
  assert.deepEqual(await n8n.runStage('1c'), { started: true, stage: '1c' });
  assert.equal((await n8n.status()).tables.sequences.total, 2);
  assert.deepEqual(await n8n.feedback({ sequenceKey: 'fixture-apollo-person-001', decision: 'approved', at: '2026-12-09T10:00:00Z' }), { ok: true, matched: 1 });
  assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
    'POST https://n8n.example/webhook/gtm/vendors', 'POST https://n8n.example/webhook/gtm/run', 'GET https://n8n.example/webhook/gtm/status', 'POST https://n8n.example/webhook/gtm/feedback',
  ]);
  for (const c of calls) assert.equal(c.headers.get('x-gtm-secret'), SECRET);
  assert.deepEqual(calls[0].body, { vendors: [{ name: 'Vendor Probe Services', website: 'vendor-probe.example', reviewUrls: '' }] });
  assert.deepEqual(calls[1].body, { stage: '1c' });
  assert.equal(calls[2].body, undefined);
});

test('errors are typed and never carry the secret', async () => {
  const bad = n8nClient({ env, fetch: fakeFetch(() => ok({ error: 'stage must be one of 1a, 1b' }, 400)).f });
  await assert.rejects(bad.runStage('2'), (e: Error) => e instanceof N8nHttpError && e.status === 400 && /stage must be one of/.test(e.message));
  const down = n8nClient({ env, fetch: fakeFetch(() => ok({ error: 'internal' }, 500)).f });
  await assert.rejects(down.status(), (e: Error) => e instanceof N8nHttpError && e.status === 500 && !/internal/.test(e.message));
  const shape = n8nClient({ env, fetch: fakeFetch(() => ok({ vendors: { new: 1 } })).f });
  await assert.rejects(shape.status(), N8nBadResponseError);
  const slow = n8nClient({ env, timeoutMs: 20, fetch: ((_u: unknown, init?: RequestInit) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch });
  await assert.rejects(slow.status(), N8nTimeoutError);
  const unreachable = n8nClient({ env, fetch: (() => Promise.reject(new TypeError(`fetch failed ${SECRET}`))) as typeof fetch });
  await assert.rejects(unreachable.status(), (e: Error) => !e.message.includes(SECRET));
});

test('not configured: refused before any request; bad input refused before any request', async () => {
  const { f, calls } = fakeFetch(() => ok({}));
  await assert.rejects(n8nClient({ env: { N8N_WEBHOOK_BASE_URL: 'https://n8n.example/webhook' }, fetch: f }).status(), N8nNotConfiguredError);
  await assert.rejects(n8nClient({ env: {}, fetch: f }).runStage('1a'), N8nNotConfiguredError);
  const n8n = n8nClient({ env, fetch: f });
  assert.throws(() => n8n.addVendors(Array.from({ length: 21 }, (_, i) => ({ name: `V${i}`, website: `v${i}.example`, reviewUrls: '' }))));
  assert.throws(() => n8n.runStage('9' as never));
  assert.equal(calls.length, 0);
});

test('the n8n sequenceKey comes from the artifact external_ref, never the artifact id', () => {
  assert.equal(sequenceKeyFromRef('fixture-apollo-person-001:1'), 'fixture-apollo-person-001');
  assert.equal(sequenceKeyFromRef('fixture-apollo-person-001:li2'), 'fixture-apollo-person-001');
  assert.equal(sequenceKeyFromRef('a:b:3'), 'a:b');
  assert.equal(sequenceKeyFromRef(null), null);
  assert.equal(sequenceKeyFromRef('no-step-suffix'), null);
});

test('feedback job posts { sequenceKey, decision, reason, at }; matched 0 is success but logged', async () => {
  const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { external_ref: 'fixture-apollo-person-001:1' } }) }) }) }) } as never;
  const { f, calls } = fakeFetch(() => ok({ ok: true, matched: 0 }));
  const warn = console.warn;
  const logged: string[] = [];
  console.warn = (m: string) => logged.push(m);
  try {
    const r = await sendN8nFeedback(db, { artifactId: '00000000-0000-4000-8000-0000000000f1', decision: 'rejected', reason: 'Too long', at: '2026-12-09T10:00:00.000Z' }, n8nClient({ env, fetch: f }));
    assert.deepEqual(r, { matched: 0 });
  } finally {
    console.warn = warn;
  }
  assert.deepEqual(calls[0].body, { sequenceKey: 'fixture-apollo-person-001', decision: 'rejected', reason: 'Too long', at: '2026-12-09T10:00:00.000Z' });
  assert.equal(logged.length, 1);
  assert.match(logged[0], /matched no sequence/);
});

test('decisions are queued where they happen: approve (and approve similar), reject, sent, replied or bounced', () => {
  const read = (p: string) => readFileSync(join(import.meta.dirname, '..', '..', p), 'utf8');
  const inbox = read('lib/actions/inbox.ts');
  assert.match(inbox, /enqueueN8nFeedback\(admin, art\.id, 'approved'\)/);
  assert.match(inbox, /enqueueN8nFeedback\(admin, art\.id, 'rejected', reason\)/);
  assert.match(inbox, /const r = await approveDraft\(p\.id\)/, 'approve similar goes through approveDraft');
  const exec = read('lib/pipeline/execute.ts');
  assert.match(exec, /enqueueN8nFeedback\(db, art\.id, 'sent'\)/);
  assert.match(exec, /enqueueN8nFeedback\(db, t\.artifact_id, c\.classification === 'bounce' \? 'bounced' : 'replied'/);
  assert.match(read('lib/jobs/worker.ts'), /'n8n\.feedback': \(db, j\) => sendN8nFeedback\(db, j\.payload\)/);
});

const queueFixture = () => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'research-queue.example.json'), 'utf8'));

test('research queue: GET with limit, config validated whole, accounts left for the worker to check one by one', async () => {
  const fixture = queueFixture();
  const { f, calls } = fakeFetch(() => ok({ ...fixture, accounts: [...fixture.accounts, { domain: 'not a domain' }] }));
  const n8n = n8nClient({ env, fetch: f });
  const q = await n8n.researchQueue(3);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, 'https://n8n.example/webhook/gtm/research-queue?limit=3');
  assert.equal(calls[0].headers.get('x-gtm-secret'), SECRET);
  assert.equal(q.accounts.length, 3);
  assert.equal(q.config.limits.email1MaxWords, 90);
  assert.deepEqual(q.config.proofByRole, { CEO: 'cost', CFO: 'cost', CTO: 'handover', COO: 'handover' });
  // limit outside 1..5 never reaches n8n (the queue marks rows Researching)
  for (const bad of [0, 6, 2.5]) assert.throws(() => n8n.researchQueue(bad), /limit must be 1 to 5/);
  assert.equal(calls.length, 1);
  // a config that is not whole is a bad response, not a partial batch
  const broken = n8nClient({ env, fetch: fakeFetch(() => ok({ accounts: [], config: { ...fixture.config, limits: undefined } })).f });
  await assert.rejects(broken.researchQueue(1), N8nBadResponseError);
});

test('research result: body validated before sending; reply shape and 400 { error } surfaced', async () => {
  const body = {
    domain: 'https://www.fixture-freight.example/', status: 'No Contacts' as const, platformName: '', platformDescription: '', platformUsers: '', inHouseEngineering: '',
    companyNews: '', brief: '## Fixture', briefSources: [], abVariant: 'A' as const, model: 'fixture-model', contacts: [],
  };
  const { f, calls } = fakeFetch(() => ok({ ok: true, domain: 'fixture-freight.example', status: 'No Contacts', contacts: [] }));
  const r = await n8nClient({ env, fetch: f }).postResearchResult(body);
  assert.equal(r.ok, true);
  assert.equal(calls[0].url, 'https://n8n.example/webhook/gtm/research-result');
  assert.equal((calls[0].body as { domain: string }).domain, 'fixture-freight.example');
  await assert.rejects(n8nClient({ env, fetch: f }).postResearchResult({ ...body, status: 'Done' as never }));
  assert.equal(calls.length, 1, 'a bad status never reaches n8n');
  const rejected = n8nClient({ env, fetch: fakeFetch(() => ok({ error: 'apolloId not in leaders' }, 400)).f });
  await assert.rejects(rejected.postResearchResult(body), (e: Error) => e instanceof N8nHttpError && /apolloId not in leaders/.test(e.message));
});
