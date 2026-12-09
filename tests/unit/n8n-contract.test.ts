/** n8n bridge contract (PHASE_N8N_BRIDGE.md section 4). Synthetic `.example` data only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  MAX_ITEMS, feedbackRequest, feedbackResponse, issuePaths, runRequest, runResponse, statusResponse, syncItem, syncRequest, vendorsRequest, vendorsResponse,
} from '../../lib/integrations/n8n/contract';

const fixture = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'n8n-sync.example.json'), 'utf8'));
const clone = () => structuredClone(fixture);

test('the synthetic fixture passes the envelope and every item', () => {
  const env = syncRequest.parse(fixture);
  assert.equal(env.items.length, 2);
  for (const it of env.items) assert.equal(syncItem.safeParse(it).success, true);
});

test('unknown keys are ignored and strings trimmed and normalised', () => {
  const a = syncItem.parse(fixture.items[0]);
  assert.equal('extraTopLevel' in a, false);
  assert.equal('unknownContactField' in a.contact, false);
  const b = syncItem.parse(fixture.items[1]);
  assert.equal(b.account.domain, 'sample-dealer.example');
  assert.equal(b.account.employees, 1200);
  assert.equal(b.account.revenue, undefined, 'blank optional string counts as missing');
  assert.equal(b.account.relationshipConfidence, 'medium');
  assert.equal(b.contact.email, 'jordan.sampleton@sample-dealer.example');
  assert.equal(b.sequence.variant, 'B');
  assert.equal(b.sequence.email2, undefined);
  assert.equal(a.account.researchModel, 'fixture-model-1');
  assert.equal(b.account.researchModel, undefined, 'researchModel is optional: older n8n sync payloads still pass');
});

test('invalid items fail with field paths only, never values', () => {
  const x = clone().items[0];
  x.account.domain = 'not a domain';
  x.contact.email = 'nobody';
  delete x.sequence.email1;
  const r = syncItem.safeParse(x);
  assert.equal(r.success, false);
  const paths = issuePaths(r.error!);
  assert.match(paths, /account\.domain/);
  assert.match(paths, /contact\.email/);
  assert.match(paths, /sequence\.email1/);
  assert.doesNotMatch(paths, /nobody|not a domain/);
});

test('oversize: more than 20 items and over-long fields are refused', () => {
  const many = clone();
  many.items = Array.from({ length: MAX_ITEMS + 1 }, () => fixture.items[0]);
  assert.equal(syncRequest.safeParse(many).success, false);
  const x = clone().items[0];
  x.account.brief = 'x'.repeat(8001);
  assert.equal(syncItem.safeParse(x).success, false);
  const y = clone().items[0];
  y.sequence.email1.body = 'x'.repeat(5001);
  assert.equal(syncItem.safeParse(y).success, false);
});

test('envelope: wrong source, version or no items is refused', () => {
  assert.equal(syncRequest.safeParse({ ...fixture, source: 'other' }).success, false);
  assert.equal(syncRequest.safeParse({ ...fixture, version: 2 }).success, false);
  assert.equal(syncRequest.safeParse({ ...fixture, items: [] }).success, false);
});

test('webhook requests: vendors capped at 20 with valid review URLs; stages are a fixed list', () => {
  const v = { name: 'Vendor Probe Services', website: 'https://vendor-probe.example', reviewUrls: 'https://reviews.example/a, https://reviews.example/b' };
  assert.equal(vendorsRequest.parse({ vendors: [v] }).vendors[0].website, 'vendor-probe.example');
  assert.equal(vendorsRequest.safeParse({ vendors: Array.from({ length: 21 }, () => v) }).success, false);
  assert.equal(vendorsRequest.safeParse({ vendors: [{ ...v, reviewUrls: 'not a url' }] }).success, false);
  assert.equal(runRequest.safeParse({ stage: '1c' }).success, true);
  assert.equal(runRequest.safeParse({ stage: '4' }).success, false);
  assert.equal(feedbackRequest.safeParse({ sequenceKey: 'k', decision: 'approved', at: new Date().toISOString() }).success, true);
  assert.equal(feedbackRequest.safeParse({ sequenceKey: 'k', decision: 'deleted', at: new Date().toISOString() }).success, false);
});

test('webhook replies: the shapes confirmed by the owner on 9 Dec', () => {
  assert.deepEqual(vendorsResponse.parse({ accepted: 2, skippedExisting: ['Vendor Probe Services'] }), { accepted: 2, skippedExisting: ['Vendor Probe Services'] });
  assert.deepEqual(vendorsResponse.parse({ accepted: 1 }).skippedExisting, []);
  assert.equal(runResponse.parse({ started: true, stage: '2' }).stage, '2');
  const t = { total: 3, byStatus: { new: 2, done: 1 } };
  const s = statusResponse.parse({ tables: { vendors: t, mentions: t, accounts: t, contacts: t, sequences: t }, lastRunAt: '2026-12-09T10:00:00Z' });
  assert.equal(s.tables.sequences.byStatus.new, 2);
  assert.equal(statusResponse.safeParse({ vendors: { new: 1 } }).success, false, 'the old section 4.2 shape is not accepted');
  assert.deepEqual(feedbackResponse.parse({ ok: true, matched: 0 }), { ok: true, matched: 0 });
});
