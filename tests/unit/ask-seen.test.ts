import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEEN_MAX, claimUnsummarised, unreadCount } from '../../lib/ask/seen';

function store(initial?: string) {
  const m = new Map<string, string>(initial === undefined ? [] : [['k', initial]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
}

test('each id is claimed for a summary once, across calls (tabs share the store)', () => {
  const s = store();
  assert.deepEqual(claimUnsummarised(s, ['a', 'b', 'a'], 'k'), ['a', 'b']);
  assert.deepEqual(claimUnsummarised(s, ['a', 'b'], 'k'), []);
  assert.deepEqual(claimUnsummarised(s, ['b', 'c'], 'k'), ['c']);
});

test('the stored list is capped', () => {
  const s = store();
  claimUnsummarised(s, Array.from({ length: SEEN_MAX + 50 }, (_, i) => `id${i}`), 'k');
  assert.equal(JSON.parse(s.m.get('k')!).length, SEEN_MAX);
});

test('corrupt or blocked storage means no automatic summary, not repeated ones', () => {
  assert.deepEqual(claimUnsummarised(store('{nope'), ['a'], 'k'), []);
  assert.deepEqual(claimUnsummarised(store('{"a":1}'), ['a'], 'k'), []);
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => {} };
  assert.deepEqual(claimUnsummarised(blocked, ['a'], 'k'), []);
});

test('unread count ignores ids already stored', () => {
  assert.equal(unreadCount(store('["a"]'), ['a', 'b', 'c', 'c'], 'k'), 2);
  assert.equal(unreadCount(store('bad'), ['a'], 'k'), 0);
});
