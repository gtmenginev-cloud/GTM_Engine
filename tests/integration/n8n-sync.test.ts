/**
 * Integration test: POST /api/integrations/n8n/sync against the local database (PHASE_N8N_BRIDGE.md sections 4.1, 6, 10).
 * Uses the synthetic fixture tests/fixtures/n8n-sync.example.json (`.example` domains, fictional people and vendor).
 * Sets up the campaign and proof items with the same code as scripts/n8n/*.ts and removes what it created.
 * Run: npm run test:integration (needs `npm run db:start` and `npm run db:dev-users`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import { POST } from '../../app/api/integrations/n8n/sync/route';
import { loadInbox } from '../../lib/inbox/load';
import { n8nClient } from '../../lib/integrations/n8n/client';
import { enqueueN8nFeedback, sendN8nFeedback } from '../../lib/integrations/n8n/feedback';
import { MockMailProvider } from '../../lib/mail/mock';
import { executeTouch } from '../../lib/pipeline/execute';
import { readDb, selectOnlyClient } from '../../lib/ask/read-db';
import { loadManualTasks } from '../../lib/outbound/tasks';
import { JUDGE_SKIPPED_DETAIL } from '../../lib/integrations/n8n/fence';
import { VD_CAMPAIGN_NAME, VD_PROOF, externalRef } from '../../lib/integrations/n8n/constants';
import { VD_PROOF_ITEMS, ensureCampaign, ensureProofItems } from '../../lib/integrations/n8n/setup';

process.loadEnvFile?.('.env.local');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const fixture = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'n8n-sync.example.json'), 'utf8'));
const SECRET = 'test-ingest-secret-not-real';
const OWNER = '00000000-0000-4000-8000-000000000002'; // dev.campaigns@indexnine.com (scripts/dev-users.sql)
const DOMAINS = ['fixture-freight.example', 'sample-dealer.example', 'vendor-named.example', 'batch-ok.example'];
const saved = { ...process.env };
let campaignId = '';
let createdCampaign = false;
let createdProofs: string[] = [];
const geminiCalls: string[] = [];
const logs: string[] = [];
const realFetch = globalThis.fetch;
const realLog = { info: console.info, error: console.error, log: console.log, warn: console.warn };

const req = (body: unknown, headers: Record<string, string> = { authorization: `Bearer ${SECRET}` }) =>
  new NextRequest('http://localhost/api/integrations/n8n/sync', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const call = async (body: unknown, headers?: Record<string, string>) => {
  const res = await POST(req(body, headers));
  return { status: res.status, json: (await res.json()) as { results?: { sequenceKey: string; status: string; artifactId?: string; reason?: string }[]; error?: string } };
};
const item = (i: number) => structuredClone(fixture.items[i]);

/**
 * Drafts first, then accounts: deleting an account removes its signals, and `citations.signal_id` is `on delete set
 * null`, which the citations check refuses while the citing draft still exists (existing schema behaviour). Events are
 * append-only and keep their ids-only rows.
 */
async function removeTestRows() {
  const { data: accs } = await db.from('accounts').select('id').in('domain', DOMAINS);
  const accIds = (accs ?? []).map((a) => a.id);
  const { data: arts } = accIds.length ? await db.from('artifacts').select('id').in('account_id', accIds) : { data: [] };
  const artIds = (arts ?? []).map((a) => a.id);
  if (artIds.length) await db.from('jobs').delete().eq('kind', 'n8n.feedback').in('payload->>artifactId', artIds);
  await db.from('people').delete().like('external_ref', 'fixture-apollo-person-%');
  if (!accIds.length) return;
  const { error: e1 } = await db.from('artifacts').delete().in('account_id', accIds);
  if (e1) throw new Error(`cleanup artifacts: ${e1.message}`);
  const { error: e2 } = await db.from('accounts').delete().in('id', accIds);
  if (e2) throw new Error(`cleanup accounts: ${e2.message}`);
}

before(async () => {
  process.env.N8N_INGEST_SECRET = SECRET;
  process.env.GEMINI_API_KEY = 'test-not-a-real-key';
  delete process.env.GEMINI_PAID;
  await db.from('system_state').update({ kill_switch: false }).eq('singleton', true);
  const { data: existing } = await db.from('campaigns').select('id').eq('name', VD_CAMPAIGN_NAME).maybeSingle();
  const { data: mb } = await db.from('mailboxes').select('address').eq('status', 'active').limit(1).single();
  const plan = await ensureCampaign(db, { N8N_CAMPAIGN_OWNER_EMAIL: 'dev.campaigns@indexnine.com', TEST_SENDER_MAILBOX: mb!.address }, { apply: true });
  assert.deepEqual(plan.problems, []);
  campaignId = plan.campaignId!;
  createdCampaign = !existing;
  const proofs = await ensureProofItems(db, { apply: true, activate: true });
  createdProofs = proofs.created;
  await removeTestRows();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (/generativelanguage|googleapis|aiplatform/.test(url)) geminiCalls.push(url);
    return realFetch(input, init);
  }) as typeof fetch;
  for (const k of ['info', 'error', 'log', 'warn'] as const) console[k] = (...a: unknown[]) => { logs.push(a.map(String).join(' ')); };
});

after(async () => {
  globalThis.fetch = realFetch;
  Object.assign(console, realLog);
  for (const k of ['N8N_INGEST_SECRET', 'GEMINI_API_KEY', 'GEMINI_PAID', 'TEST_RECIPIENT_MAILBOX', 'ALLOW_REAL_RECIPIENTS']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  await removeTestRows();
  if (createdProofs.length) {
    const { error } = await db.from('proof_items').delete().in('code', createdProofs);
    if (error) throw new Error(`cleanup proof items: ${error.message}`);
  }
  if (createdCampaign) await db.from('campaigns').delete().eq('id', campaignId);
});

test('auth: missing env is 503, missing or wrong bearer token is 401, oversize body is 413', async () => {
  delete process.env.N8N_INGEST_SECRET;
  assert.equal((await call(fixture)).status, 503);
  process.env.N8N_INGEST_SECRET = SECRET;
  assert.equal((await call(fixture, {})).status, 401);
  assert.equal((await call(fixture, { authorization: 'Bearer wrong-secret' })).status, 401);
  assert.equal((await call(fixture, { authorization: SECRET })).status, 401, 'the Bearer scheme is required');
  assert.equal((await call(`{"pad":"${'x'.repeat(1_000_001)}"}`)).status, 413);
  assert.equal((await call('{not json')).status, 400);
  assert.equal((await call({ ...fixture, items: Array(21).fill(fixture.items[0]) })).status, 400);
});

test('first call creates account, person, signal, research answers, the Inbox draft, steps 2 and 3 and the LinkedIn notes', async () => {
  const r = await call(fixture);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results!.map((x) => [x.sequenceKey, x.status]), [['fixture-apollo-person-001', 'created'], ['fixture-apollo-person-002', 'created']]);

  const { data: acc } = await db.from('accounts').select('id, source, is_synthetic, external_ref, region, revenue_usd, lifecycle').eq('domain', 'fixture-freight.example').single();
  assert.deepEqual({ ...acc, id: undefined }, { id: undefined, source: 'n8n', is_synthetic: false, external_ref: 'fixture-freight.example', region: 'US', revenue_usd: 220_000_000, lifecycle: 'Target' });
  const { data: ca } = await db.from('campaign_accounts').select('status').eq('campaign_id', campaignId).eq('account_id', acc!.id).single();
  assert.equal(ca!.status, 'passed');
  const { data: person } = await db.from('people').select('id, email, email_status, committee_role, external_ref, apollo_id').eq('account_id', acc!.id).single();
  assert.deepEqual({ ...person, id: undefined }, { id: undefined, email: 'avery.testwell@fixture-freight.example', email_status: 'verified', committee_role: 'champion', external_ref: 'fixture-apollo-person-001', apollo_id: 'fixture-apollo-person-001' });
  const { data: sig } = await db.from('signals').select('id, kind, source_url, status').eq('account_id', acc!.id).single();
  assert.equal(sig!.kind, 'news');
  const { data: answers } = await db.from('research_answers').select('question_key, value, campaign_id').eq('account_id', acc!.id).order('question_key');
  assert.deepEqual(answers!.map((a) => a.question_key), ['account_brief', 'brief_sources', 'in_house_engineering', 'incumbent_vendor', 'platform', 'platform_users', 'relationship_confidence', 'research_model']);
  const val = (k: string) => answers!.find((a) => a.question_key === k)!.value;
  assert.equal(val('account_brief'), '## Fixture brief\nSynthetic test data only. an outside partner runs the portal.', 'the vendor is scrubbed out of the brief');
  assert.equal(val('brief_sources'), 'https://fixture-freight.example/about\nhttps://fixture-freight.example/news');
  assert.equal(val('research_model'), 'fixture-model-1');
  assert.equal(answers!.find((a) => a.question_key === 'incumbent_vendor')!.campaign_id, null, 'incumbent vendor is account-level');

  // Step 1: in the Inbox, cohort "(n8n)", approval for the campaign owner, guards run.
  const step1Id = r.json.results![0].artifactId!;
  const { data: a1 } = await db.from('artifacts').select('status, cohort, author_kind, external_ref, sequence_step, angle, external_notes').eq('id', step1Id).single();
  assert.deepEqual(a1, { status: 'pending_approval', cohort: `${VD_CAMPAIGN_NAME} · step 1 (n8n)`, author_kind: 'automation', external_ref: externalRef.email('fixture-apollo-person-001', 1), sequence_step: 1, angle: 'Vendor displacement A', external_notes: null });
  const { data: appr } = await db.from('approvals').select('state, approver_user_id').eq('artifact_id', step1Id).single();
  assert.deepEqual(appr, { state: 'pending', approver_user_id: OWNER });
  const { data: ver } = await db.from('artifact_versions').select('id, body').eq('artifact_id', step1Id).single();
  assert.match(ver!.body, /\n--\n.*\n.*unsubscribe/s, 'footer added by the existing code');
  const { data: guards } = await db.from('guard_runs').select('guard, result, detail').eq('artifact_version_id', ver!.id).eq('phase', 'draft');
  const g = Object.fromEntries(guards!.map((x) => [x.guard, x]));
  for (const name of ['proof_lock', 'signal_age', 'region_policy', 'vendor_name', 'stale_proof', 'naming', 'anti_slop', 'suppression', 'caps']) assert.equal(g[name]?.result, 'pass', `${name}: ${g[name]?.detail}`);
  assert.deepEqual(g.llm_judge, { guard: 'llm_judge', result: 'warn', detail: JUDGE_SKIPPED_DETAIL });
  const { data: cites } = await db.from('citations').select('proof_items(code), signal_id').eq('artifact_version_id', ver!.id);
  assert.deepEqual(cites!.map((c) => (c.proof_items as unknown as { code: string } | null)?.code ?? (c.signal_id ? 'signal' : '?')).sort(), [VD_PROOF.costResult, VD_PROOF.auditOffer, 'signal'].sort());

  // Steps 2 and 3 stored (not in the Inbox), LinkedIn notes for the manual tasks.
  const { data: later } = await db.from('artifacts').select('kind, sequence_step, status, external_ref').eq('person_id', person!.id).neq('id', step1Id).order('sequence_step');
  assert.deepEqual(later, [
    { kind: 'linkedin_note', sequence_step: 2, status: 'draft', external_ref: 'fixture-apollo-person-001:li1' },
    { kind: 'email', sequence_step: 3, status: 'draft', external_ref: 'fixture-apollo-person-001:2' },
    { kind: 'linkedin_note', sequence_step: 4, status: 'draft', external_ref: 'fixture-apollo-person-001:li2' },
    { kind: 'email', sequence_step: 5, status: 'draft', external_ref: 'fixture-apollo-person-001:3' },
  ]);
  const inbox = await loadInbox(db, OWNER);
  const mine = inbox.filter((i) => i.cohort.includes('(n8n)'));
  assert.deepEqual(mine.map((i) => i.step).sort(), [1, 1], 'only the two step-1 drafts are in the Inbox');

  // Item 2: variant B cites the handover proof; its lint issues are kept for the Inbox card.
  const { data: a2 } = await db.from('artifacts').select('external_notes, angle').eq('id', r.json.results![1].artifactId!).single();
  assert.deepEqual(a2, { external_notes: 'n8n lint: email 1: question could be shorter', angle: 'Vendor displacement B' });
  const { data: ev } = await db.from('events').select('data').eq('kind', 'n8n.sync.item').eq('ref_id', step1Id).single();
  assert.equal(JSON.stringify(ev!.data).includes('avery'), false, 'the event carries ids only');
});

test('a repeat call returns duplicate and changes nothing', async () => {
  const before = (await db.from('artifacts').select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId)).count;
  const r = await call(fixture);
  assert.deepEqual(r.json.results!.map((x) => x.status), ['duplicate', 'duplicate']);
  const after = (await db.from('artifacts').select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId)).count;
  assert.equal(after, before);
});

test('a draft that names the vendor is stored as blocked, with a guard row and no approval', async () => {
  const x = item(0);
  x.sequenceKey = 'fixture-apollo-person-003';
  x.contact.apolloPersonId = 'fixture-apollo-person-003';
  x.contact.email = 'casey@vendor-named.example';
  x.account.domain = 'vendor-named.example';
  x.sequence.email1.body = 'Hi Casey,\n\nIs Vendor Probe still running the dealer portal for you?\n\nOpen to a 20-minute call?';
  const r = await call({ ...fixture, items: [x] });
  assert.equal(r.json.results![0].status, 'created');
  const id = r.json.results![0].artifactId!;
  const { data: a } = await db.from('artifacts').select('status, current_version').eq('id', id).single();
  assert.equal(a!.status, 'blocked');
  assert.equal((await db.from('approvals').select('id').eq('artifact_id', id)).data!.length, 0);
  const { data: v } = await db.from('artifact_versions').select('id').eq('artifact_id', id).single();
  const { data: g } = await db.from('guard_runs').select('result, detail').eq('artifact_version_id', v!.id).eq('guard', 'vendor_name').single();
  assert.equal(g!.result, 'fail');
  assert.doesNotMatch(g!.detail, /probe/i, 'the guard detail does not repeat the vendor name');
});

test('one bad item never fails the batch; reasons name fields, not values', async () => {
  const bad = item(1);
  bad.sequenceKey = 'fixture-apollo-person-004';
  bad.contact.email = 'not-an-email';
  const good = item(1);
  good.sequenceKey = 'fixture-apollo-person-005';
  good.contact.apolloPersonId = 'fixture-apollo-person-005';
  good.contact.email = 'morgan@batch-ok.example';
  good.account.domain = 'batch-ok.example';
  const r = await call({ ...fixture, items: [bad, good] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.results!.map((x) => x.status), ['rejected', 'created']);
  assert.match(r.json.results![0].reason!, /contact\.email/);
  assert.doesNotMatch(r.json.results![0].reason!, /not-an-email/);
});

test('approval queues n8n.feedback once; sending is redirected to TEST_RECIPIENT_MAILBOX and queues "sent"', async () => {
  const { data: step1 } = await db.from('artifacts').select('id, current_version, person_id').eq('external_ref', externalRef.email('fixture-apollo-person-001', 1)).single();
  const id = step1!.id;
  // What approveDraft does after its guard re-check (the server action itself needs a signed-in session).
  assert.deepEqual(await enqueueN8nFeedback(db, id, 'approved'), { queued: true });
  assert.deepEqual(await enqueueN8nFeedback(db, id, 'approved'), { queued: false }, 'idempotency key artifact id + decision');
  assert.deepEqual(await enqueueN8nFeedback(db, '00000000-0000-4000-8000-00000000dead', 'approved'), { queued: false }, 'not an n8n artifact');
  const { data: job } = await db.from('jobs').select('kind, status, payload').eq('idempotency_key', `n8n:feedback:${id}:approved`).single();
  assert.equal(job!.kind, 'n8n.feedback');
  assert.equal((job!.payload as { decision: string }).decision, 'approved');

  const { data: ver } = await db.from('artifact_versions').select('subject, body').eq('artifact_id', id).eq('version', step1!.current_version).single();
  await db.from('approvals').update({ state: 'approved', decided_by: OWNER, decided_at: new Date().toISOString(), snapshot: { version: step1!.current_version, subject: ver!.subject, body: ver!.body } }).eq('artifact_id', id);
  await db.from('artifacts').update({ status: 'approved' }).eq('id', id);
  const { data: camp } = await db.from('campaigns').select('sender_mailbox_id').eq('id', campaignId).single();
  const { data: touch } = await db.from('touches').insert({ artifact_id: id, mailbox_id: camp!.sender_mailbox_id, to_email: 'avery.testwell@fixture-freight.example', status: 'queued' }).select('id').single();
  process.env.TEST_RECIPIENT_MAILBOX = 'redirect@test-recipient.example';
  delete process.env.ALLOW_REAL_RECIPIENTS;
  const sent = await executeTouch(db, touch!.id, new MockMailProvider());
  assert.equal(sent.status, 'sent', sent.note);
  const { data: t } = await db.from('touches').select('status, to_email, delivered_to').eq('id', touch!.id).single();
  assert.deepEqual(t, { status: 'sent', to_email: 'avery.testwell@fixture-freight.example', delivered_to: 'redirect@test-recipient.example' });

  // Q2: the LinkedIn step appears on Tasks only after step 1 is sent, with this person's own note to copy (D6).
  const li = (await loadManualTasks(db)).find((x) => x.channel === 'LinkedIn' && x.p.full_name === fixture.items[0].contact.fullName);
  assert.equal(li?.step, 2);
  assert.equal(li?.note, fixture.items[0].sequence.linkedin1);
  // Ask reads the same loader through the fenced read layer: on the free tier the n8n person's task is not there.
  const fenced = await loadManualTasks(selectOnlyClient(readDb(db, {})));
  assert.equal(fenced.some((x) => x.p.full_name === fixture.items[0].contact.fullName), false);

  const { data: sentJob } = await db.from('jobs').select('payload').eq('idempotency_key', `n8n:feedback:${id}:sent`).single();
  const posted: unknown[] = [];
  const fakeN8n = (async (_u: RequestInfo | URL, init?: RequestInit) => { posted.push(JSON.parse(String(init!.body))); return new Response(JSON.stringify({ ok: true, matched: 1 }), { status: 200 }); }) as typeof fetch;
  await sendN8nFeedback(db, sentJob!.payload as Record<string, unknown>, n8nClient({ env: { N8N_WEBHOOK_BASE_URL: 'https://n8n.example/webhook', N8N_WEBHOOK_SECRET: 'x' }, fetch: fakeN8n }));
  assert.equal((posted[0] as { sequenceKey: string }).sequenceKey, 'fixture-apollo-person-001', 'the Apollo person id, not the artifact id');
  assert.equal((posted[0] as { decision: string }).decision, 'sent');
});

test('no Gemini request was made and nothing from the payload was logged', () => {
  assert.deepEqual(geminiCalls, []);
  const all = logs.join('\n');
  for (const s of ['Avery', 'avery.testwell', 'Vendor Probe', 'dealer portal', 'Jordan']) assert.equal(all.includes(s), false, `log contains "${s}"`);
  assert.ok(logs.some((l) => l.startsWith('[n8n.sync] items=')), 'counts are logged');
});

test('proof items used by the drafts are anonymized and carry no client name', async () => {
  const { data } = await db.from('proof_items').select('code, naming, client_name, status').in('code', VD_PROOF_ITEMS.map((p) => p.code));
  for (const p of data!) assert.deepEqual([p.naming, p.client_name], ['anonymized', null], p.code);
});
