import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FIRST_LOOKBACK_MS, MAX_LOOKBACK_MS, MAX_UPDATES, UPDATES_PER_KIND, platformUpdates, updatesSince } from '../../lib/ask/sources/platform';
import type { AskCtx } from '../../lib/ask/sources/types';
import { badgeCounts, badgeLabel, badgeTotal, claimUnsummarised, readCursor, saveCursor, shownKey } from '../../lib/ask/seen';

const NOW = Date.parse('2026-12-01T12:00:00.000Z');
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

/** Fake ReadDb: records each query and returns rows per table, honouring gt(column, since) and limit. */
function fakeDb(data: Record<string, Record<string, unknown>[]>) {
  const log: { table: string; ops: string[] }[] = [];
  const db = {
    select(table: string) {
      const entry = { table, ops: [] as string[] };
      log.push(entry);
      let rows = [...(data[table] ?? [])];
      const b = {
        eq: (c: string, v: unknown) => { entry.ops.push(`eq ${c}=${v}`); rows = rows.filter((r) => r[c] === undefined || r[c] === v); return b; },
        gt: (c: string, v: string) => { entry.ops.push(`gt ${c}>${v}`); rows = rows.filter((r) => String(r[c]) > v); return b; },
        order: () => b,
        limit: (n: number) => { entry.ops.push(`limit ${n}`); return Promise.resolve({ data: rows.slice(0, n), error: null }); },
      };
      return b;
    },
  };
  return { db: db as never, log };
}
const ctx = (roles: string[], db: never) => ({ user: { id: 'me', email: 'a@x.example', roles }, db, env: {}, path: '/' }) as unknown as AskCtx;

test('cursor: missing → last 24 h; future → now; very old → 7 days; valid kept', () => {
  assert.equal(updatesSince(undefined, NOW), iso(FIRST_LOOKBACK_MS));
  assert.equal(updatesSince('not a date', NOW), iso(FIRST_LOOKBACK_MS));
  assert.equal(updatesSince(iso(-3600_000), NOW), iso(0));
  assert.equal(updatesSince('2020-01-01T00:00:00.000Z', NOW), iso(MAX_LOOKBACK_MS));
  assert.equal(updatesSince(iso(3600_000), NOW), iso(3600_000));
});

test('platform updates: only items strictly after the cursor, newest cursor returned, ids prefixed', async () => {
  const cursor = iso(2 * 3600_000);
  const { db, log } = fakeDb({
    replies: [
      { id: 'r-new', received_at: iso(3600_000), classification: 'interested', body_excerpt: 'Yes, call me', touches: { artifact_id: 'a1', artifacts: { accounts: { name: 'Northwind' } } } },
      { id: 'r-old', received_at: cursor, classification: 'later' }, // exactly at the cursor: already shown
    ],
    approvals: [{ id: 'p1', artifact_id: 'a2', approver_user_id: 'me', created_at: iso(600_000), state: 'pending', artifacts: { kind: 'email', accounts: { name: 'Acme' } } }],
    jobs: [{ id: 'j1', kind: 'research.account', attempts: 3, updated_at: iso(60_000), status: 'failed' }],
    signals: [{ id: 's1', kind: 'funding', summary: 'Raised a round', detected_at: iso(30_000), account_id: 'acc1', accounts: { name: 'Acme' } }],
  });
  const out = await platformUpdates(ctx(['manager'], db), cursor, NOW);
  assert.deepEqual(out.items.map((i) => i.id), ['signal:s1', 'job:j1', 'approval:p1', 'reply:r-new']);
  assert.equal(out.cursor, iso(30_000));
  assert.match(out.items.find((i) => i.kind === 'approval')!.subtitle, /waiting on you/);
  assert.equal(out.items.find((i) => i.kind === 'reply')!.href, '/inbox?item=a1');
  assert.ok(!JSON.stringify(out).includes('last_error'));
  for (const q of log) assert.ok(q.ops.includes(`limit ${UPDATES_PER_KIND}`), q.table);
  assert.ok(log.find((q) => q.table === 'approvals')!.ops.includes('eq state=pending'));
  assert.ok(log.find((q) => q.table === 'jobs')!.ops.includes('eq status=failed'));
});

test('platform updates: failed jobs for operators only; nothing new keeps the cursor', async () => {
  const { db, log } = fakeDb({ jobs: [{ id: 'j1', kind: 'x', attempts: 1, updated_at: iso(1000), status: 'failed' }] });
  const out = await platformUpdates(ctx(['seller'], db), iso(5000), NOW);
  assert.equal(out.items.length, 0);
  assert.ok(!log.some((q) => q.table === 'jobs'));
  assert.equal(out.cursor, iso(5000));
});

test('platform updates are capped per poll', async () => {
  const many = (n: number, f: (i: number) => Record<string, unknown>) => Array.from({ length: n }, (_, i) => f(i));
  const { db } = fakeDb({
    replies: many(9, (i) => ({ id: `r${i}`, received_at: iso(1000 + i) })),
    approvals: many(9, (i) => ({ id: `p${i}`, artifact_id: 'a', created_at: iso(2000 + i), state: 'pending' })),
    jobs: many(9, (i) => ({ id: `j${i}`, kind: 'k', attempts: 1, updated_at: iso(3000 + i), status: 'failed' })),
    signals: many(9, (i) => ({ id: `s${i}`, kind: 'k', detected_at: iso(4000 + i), account_id: 'a' })),
  });
  const out = await platformUpdates(ctx(['admin'], db), undefined, NOW);
  assert.equal(out.items.length, Math.min(MAX_UPDATES, 4 * UPDATES_PER_KIND));
});

function store() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

test('badge: counts unshown items per source and labels them', () => {
  const s = store();
  const sources = [
    { name: 'gmail', ids: ['m1', 'm2'], badge: ['new email', 'new emails'] as [string, string] },
    { name: 'platform', ids: ['reply:1', 'approval:2', 'signal:3'], badge: ['platform update', 'platform updates'] as [string, string] },
  ];
  let counts = badgeCounts(s, sources);
  assert.equal(badgeTotal(counts), 5);
  assert.equal(badgeLabel(counts), 'Ask, 2 new emails, 3 platform updates');
  claimUnsummarised(s, ['m1', 'm2'], shownKey('gmail')); // panel opened
  claimUnsummarised(s, ['reply:1', 'approval:2'], shownKey('platform'));
  counts = badgeCounts(s, sources);
  assert.equal(badgeLabel(counts), 'Ask, 1 platform update');
  claimUnsummarised(s, ['signal:3'], shownKey('platform'));
  assert.equal(badgeLabel(badgeCounts(s, sources)), 'Ask');
  assert.equal(badgeTotal(badgeCounts(s, sources)), 0);
});

test('cursor storage: per source, moves forward only, ignores invalid values', () => {
  const s = store();
  assert.equal(readCursor(s, 'platform'), undefined);
  saveCursor(s, 'platform', '2026-12-01T10:00:00.000Z');
  saveCursor(s, 'platform', '2026-12-01T09:00:00.000Z');
  saveCursor(s, 'platform', 'garbage');
  assert.equal(readCursor(s, 'platform'), '2026-12-01T10:00:00.000Z');
  assert.equal(readCursor(s, 'gmail'), undefined);
});
