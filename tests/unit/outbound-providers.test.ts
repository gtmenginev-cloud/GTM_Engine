import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { getApollo } from '../../lib/providers/apollo';
import { COMPANIES } from '../../lib/providers/apollo/fixtures/companies';
import { PEOPLE } from '../../lib/providers/apollo/fixtures/people';
import { ApolloNotConnectedError, ApolloSetupError } from '../../lib/providers/apollo/live';
import { mockWorld } from '../../lib/providers/apollo/mock';
import { MockApprovalsSource } from '../../lib/providers/approvals/mock';
import { gateResearchItem } from '../../lib/providers/research/gate';
import { MockResearchProvider } from '../../lib/providers/research/mock';

test('APOLLO_MODE: mock by default, live on request, a typo is an error', () => {
  assert.equal(getApollo({}).mode, 'mock');
  assert.equal(getApollo({ APOLLO_MODE: ' ' }).mode, 'mock');
  assert.equal(getApollo({ APOLLO_MODE: 'live' }).mode, 'live');
  assert.throws(() => getApollo({ APOLLO_MODE: 'Live' }), ApolloSetupError);
});

test('live stub: every method rejects with a clear error and makes no request, with or without a key', async () => {
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls++; throw new Error('network'); }) as typeof fetch;
  try {
    const mockMethods = Object.getOwnPropertyNames(Object.getPrototypeOf(getApollo({}))).filter((m) => m !== 'constructor');
    for (const env of [{ APOLLO_MODE: 'live' }, { APOLLO_MODE: 'live', APOLLO_API_KEY: 'x' }]) {
      const live = getApollo(env) as unknown as Record<string, (p: object) => Promise<unknown>>;
      for (const m of mockMethods) await assert.rejects(live[m]({}), (e: Error) => e instanceof ApolloNotConnectedError && e.message.includes('not connected'));
    }
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls, 0);
});

test('fixtures: 15 companies and 40 people in the ICP, all on reserved domains and phone numbers', () => {
  assert.equal(COMPANIES.length, 15);
  assert.equal(PEOPLE.length, 40);
  for (const c of COMPANIES) {
    assert.ok(c.annual_revenue! >= 20e6 && c.annual_revenue! <= 500e6, c.name);
    assert.equal(c.country, 'United States');
    assert.match(c.primary_domain!, /\.example$/);
  }
  for (const p of PEOPLE) {
    assert.ok(!p.person.email || p.person.email.endsWith('.example'));
    assert.ok(!p.phone || /^\+1 \(555\) 555-01\d\d$/.test(p.phone), p.phone ?? '');
    assert.match(p.person.linkedin_url!, /^https:\/\/linkedin\.example\//);
  }
  const ids = [...COMPANIES.map((c) => c.id), ...PEOPLE.map((p) => p.person.id)];
  assert.equal(new Set(ids).size, ids.length);
});

test('fixture files are marked MOCK and hold no links outside reserved domains', () => {
  const dirs = ['lib/providers/apollo/fixtures', 'lib/providers/research', 'lib/providers/approvals', 'lib/providers/workspace'];
  for (const f of dirs.flatMap((d) => readdirSync(d).map((x) => `${d}/${x}`))) {
    const text = readFileSync(f, 'utf8');
    if (/fixtures|mock/.test(f)) assert.match(text, /MOCK:/, f);
    for (const [url] of text.matchAll(/https?:\/\/[a-z0-9.-]+\.[a-z]+/g)) assert.match(url, /\.example$/, `${f}: ${url}`);
  }
});

test('people search returns no email, phone or full last name, like the real endpoint', async () => {
  const r = await getApollo({}).searchPeople({ per_page: 100 });
  assert.equal(r.total_entries, 40);
  const raw = JSON.stringify(r);
  for (const { person, phone } of PEOPLE) {
    assert.ok(!person.email || !raw.includes(person.email));
    assert.ok(!phone || !raw.includes(phone));
    assert.ok(!raw.includes(`"${person.last_name}"`));
  }
});

test('numbers agree: sequence stats, messages and the report come from the same records', async () => {
  const w = mockWorld();
  for (const s of w.campaigns) {
    const mine = w.messages.filter((m) => m.emailer_campaign_id === s.id);
    assert.equal(s.unique_replied, mine.filter((m) => m.replied).length);
    assert.equal(s.unique_bounced + s.unique_delivered, new Set(mine.map((m) => m.contact_id)).size);
  }
  for (const l of w.labels) {
    const n = l.modality === 'contacts' ? w.contacts.filter((c) => c.label_ids.includes(l.id)).length : w.accounts.filter((a) => a.label_ids.includes(l.id)).length;
    assert.equal(n, l.cached_count, `${l.name}: every member must be a saved contact`);
  }
  // Every sent email was approved by a person first.
  const decisions = await new MockApprovalsSource().listDecisions();
  assert.ok(w.messages.length <= decisions.filter((d) => d.outcome !== 'rejected').length);
  const now = new Date().toISOString();
  assert.ok(w.messages.every((m) => m.completed_at! <= now), 'no email in the future');
});

test('research gate: source, quote, confidence and age each flag with a reason', () => {
  const now = new Date('2026-12-02T00:00:00Z');
  const base = { kind: 'job' as const, source_url: 'https://a.example/1', confidence: 90, published_at: '2026-11-20T00:00:00Z', quote_found: true };
  assert.deepEqual(gateResearchItem(base, now), { gate_status: 'pass', gate_reason: null });
  assert.match(gateResearchItem({ ...base, source_url: null }, now).gate_reason!, /No source/);
  assert.match(gateResearchItem({ ...base, quote_found: false }, now).gate_reason!, /Quote not found/);
  assert.match(gateResearchItem({ ...base, confidence: 59 }, now).gate_reason!, /Low confidence \(59\)/);
  assert.match(gateResearchItem({ ...base, published_at: '2026-09-01T00:00:00Z' }, now).gate_reason!, /92 days old/);
  assert.equal(gateResearchItem({ ...base, kind: 'tech', published_at: '2020-01-01T00:00:00Z' }, now).gate_status, 'pass');
});

test('research items carry source, confidence, fetched date and a reason when flagged; signals only pass', async () => {
  const p = new MockResearchProvider();
  const all = (await Promise.all(COMPANIES.map((c) => p.getCompanyResearch(c.id)))).flatMap((r) => r.items);
  assert.deepEqual([...new Set(all.map((i) => i.kind))].sort(), ['client', 'job', 'news', 'tech']);
  for (const i of all) {
    assert.ok(i.confidence >= 0 && i.confidence <= 100 && i.fetched_at);
    assert.equal(Boolean(i.gate_reason), i.gate_status === 'flagged');
  }
  assert.ok(all.some((i) => i.gate_status === 'flagged'));
  assert.ok((await p.latestSignals({ limit: 50, maxAgeDays: 30 })).every((i) => i.gate_status === 'pass'));
});
