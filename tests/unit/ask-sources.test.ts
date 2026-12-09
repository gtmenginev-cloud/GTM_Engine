import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeTools, toolSpec } from '../../lib/ask/core';
import { ReadDbError, checkSelect, readDb, selectOnlyClient } from '../../lib/ask/read-db';
import { gmailSource, mailAccess } from '../../lib/ask/sources/gmail';
import { MAX_ROWS, platformSource } from '../../lib/ask/sources/platform';
import type { AskCtx } from '../../lib/ask/sources/types';

const all = [...platformSource.tools, ...gmailSource.tools];
const ctx = (roles: string[], env: Record<string, string> = {}, email = 'a@x.example') => ({ user: { id: 'u', email, roles }, db: {} as never, env, path: '/' }) as unknown as AskCtx;

test('tool names are unique, valid function names, and every input converts to JSON Schema', () => {
  const names = all.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of all) {
    assert.match(t.name, /^[A-Za-z_][A-Za-z0-9_]{0,63}$/);
    const spec = toolSpec(t);
    assert.equal((spec.parameters as { type: string }).type, 'object');
    assert.ok(!('$schema' in (spec.parameters as object)));
  }
});

test('rows per tool are capped', () => {
  for (const t of all) {
    const limit = t.input.shape.limit as unknown as { safeParse(v: unknown): { success: boolean; data?: number } } | undefined;
    if (!limit) continue;
    assert.equal(limit.safeParse(MAX_ROWS + 1).success, false, t.name);
    assert.ok((limit.safeParse(undefined).data ?? 99) <= MAX_ROWS, t.name);
  }
});

test('ReadDb allows only listed tables and columns, embeds included', () => {
  assert.doesNotThrow(() => checkSelect('approvals', 'id, artifact_id, artifacts(kind, accounts(name), campaigns(name))'));
  assert.doesNotThrow(() => checkSelect('proof_items', 'id, code, offers!inner(code, name)'));
  for (const [t, c] of [
    ['spend_ledger', 'id'],
    ['budgets', 'id'],
    ['mcp_tokens', 'id'],
    ['user_roles', 'role'],
    ['research_answers', 'id, cost'],
    ['proof_items', 'id, client_name'],
    ['profiles', 'email'],
    ['accounts', '*'],
    ['accounts', 'name:domain'],
    ['accounts', 'name::text'],
    ['approvals', 'id, artifacts(kind, budgets(limit_units))'],
    ['accounts', 'id, people(email'],
  ]) assert.throws(() => checkSelect(t, c), ReadDbError, `${t}: ${c}`);
});

test('ReadDb and the loader adapter expose select only', () => {
  const calls: string[] = [];
  // Chainable like a PostgREST builder: the read layer adds the real-data fence filters (D65) with eq/neq.
  const builder: Record<string, unknown> = { eq: () => builder, neq: () => builder };
  const fake = { from: (t: string) => ({ select: (c: string) => { calls.push(`${t}:${c}`); return builder; }, insert: () => assert.fail('insert'), update: () => assert.fail('update'), delete: () => assert.fail('delete') }), rpc: () => assert.fail('rpc') };
  const db = readDb(fake as never);
  assert.deepEqual(Object.keys(db), ['select']);
  assert.ok(Object.isFrozen(db));
  assert.equal(db.select('accounts', 'id, name') as unknown, builder);
  const client = selectOnlyClient(db) as unknown as { from: (t: string) => Record<string, unknown>; rpc?: unknown };
  assert.deepEqual(Object.keys(client.from('accounts')), ['select']);
  assert.equal(client.rpc, undefined);
  assert.throws(() => db.select('spend_ledger', 'id'), ReadDbError);
  assert.deepEqual(calls, ['accounts:id, name']);
});

test('a tool applies the default row limit and matches search text literally', async () => {
  const log: string[] = [];
  const builder: Record<string, unknown> = {};
  for (const m of ['or', 'eq', 'ilike', 'order', 'in', 'gte', 'lte', 'like']) builder[m] = (...a: unknown[]) => { log.push(`${m}(${a.map(String).join('|')})`); return builder; };
  builder.limit = (n: number) => { log.push(`limit(${n})`); return Promise.resolve({ data: [], error: null }); };
  const db = { select: () => builder } as never;
  const t = platformSource.tools.find((x) => x.name === 'search_accounts')!;
  await t.run({ ...ctx(['manager']), db }, t.input.parse({ query: '50%_off' }) as Record<string, unknown>);
  assert.ok(log.includes('limit(10)'));
  assert.ok(log.some((l) => l.includes('50\\%\\_off')), log.join(' '));
});

test('access: email needs the operate role AND emailChatAllowed; jobs status needs operate', () => {
  const on = { EMAIL_CHAT_ENABLED: 'true', EMAIL_CHAT_USERS: 'a@x.example' };
  assert.equal(mailAccess(ctx(['seller'], on)), false);
  assert.equal(mailAccess(ctx(['manager'], on, 'other@x.example')), false);
  assert.equal(mailAccess(ctx(['manager'], { ...on, EMAIL_CHAT_ENABLED: 'false' })), false);
  assert.equal(mailAccess(ctx(['campaigns'], on)), true);
  const seller = activeTools([platformSource, gmailSource], ctx(['seller'], on)).byName;
  assert.ok(!seller.has('jobs_status') && !seller.has('list_emails') && seller.has('list_inbox_requests'));
  const manager = activeTools([platformSource, gmailSource], ctx(['manager'], on)).byName;
  assert.ok(manager.has('jobs_status') && manager.has('list_emails') && manager.has('get_email'));
});
