import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanDraftContext } from '../../evals/cases';
import { extractNumericClaims, runDeterministicGuards, wordCount, mainBody } from '../../lib/guards/deterministic';

test('control: a clean, cited draft passes every deterministic guard', () => {
  const r = runDeterministicGuards(cleanDraftContext());
  assert.deepEqual(r.filter((g) => g.result === 'fail'), []);
});

test('numeric claims ignore the standard ask', () => {
  assert.deepEqual(extractNumericClaims('Would a 2-week Sprint Zero help? We cut cost by 38% in 6 weeks.'), ['38%', '6 weeks']);
});

test('word count excludes the footer', () => {
  const c = cleanDraftContext();
  assert.ok(wordCount(mainBody(c.draft.body)) < 90);
  assert.ok(wordCount(c.draft.body) > wordCount(mainBody(c.draft.body)));
});

// Incumbent vendor (n8n bridge, PHASE_N8N_BRIDGE.md section 3.5). Synthetic names only.
test('vendor_name: a draft naming the incumbent vendor, its short name or its domain fails; the detail never repeats it', () => {
  const base = cleanDraftContext();
  const ctx = (body: string, subject = base.draft.subject) => ({ ...base, vendorTerms: ['Vendor Probe Services Pvt. Ltd.', 'https://vendor-probe.example'], draft: { ...base.draft, subject, body } });
  for (const body of ['We replaced Vendor Probe Services last year.', 'Unlike vendor probe, we', 'See vendor-probe.example for details', 'Is VENDOR-PROBE still on it?']) {
    const r = runDeterministicGuards(ctx(body)).find((g) => g.guard === 'vendor_name')!;
    assert.equal(r.result, 'fail', body);
    assert.doesNotMatch(r.detail, /probe/i);
  }
  assert.equal(runDeterministicGuards(ctx('Plain body', 'Vendor Probe and you')).find((g) => g.guard === 'vendor_name')!.result, 'fail', 'subject is checked too');
  assert.equal(runDeterministicGuards(ctx('We probe the vendor market for you.')).find((g) => g.guard === 'vendor_name')!.result, 'pass', 'words in another order are not the name');
  assert.equal(runDeterministicGuards(base).find((g) => g.guard === 'vendor_name')!.result, 'pass', 'no vendor on file');
});
