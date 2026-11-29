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
