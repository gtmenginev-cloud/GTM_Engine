import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyByRules, parseReturnDate } from '../../lib/replies/classify';

test('reply rules', () => {
  assert.equal(classifyByRules('a@b.example', 'Please remove me from your list.'), 'unsubscribe');
  assert.equal(classifyByRules('a@b.example', 'Thanks, but we are not interested.'), 'not_interested');
  assert.equal(classifyByRules('mailer-daemon@googlemail.com', 'Address not found'), 'bounce');
  assert.equal(classifyByRules('a@b.example', 'I am out of the office until 12 January.'), 'ooo');
  assert.equal(classifyByRules('a@b.example', 'Send the blueprint, then let us talk in January.'), 'later');
  assert.equal(classifyByRules('a@b.example', 'Sounds good, happy to chat Thursday.'), 'interested');
  assert.equal(classifyByRules('a@b.example', 'Who are you?'), null);
});

test('ooo return date', () => {
  assert.equal(parseReturnDate('back on 12 January', new Date('2026-12-01T00:00:00Z')), '2027-01-12');
  assert.equal(parseReturnDate('away until Dec 20', new Date('2026-12-01T00:00:00Z')), '2026-12-20');
});
