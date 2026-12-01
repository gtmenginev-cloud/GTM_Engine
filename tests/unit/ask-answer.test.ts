import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { AskError, answerAsk, askInput, type AnswerDeps } from '../../lib/ask/core';
import { SourceUnavailableError, type AskCtx, type AskSource, type SourceItem } from '../../lib/ask/sources/types';
import type { GenerateWithToolsArgs } from '../../lib/providers/llm/types';

const ctx = (roles: string[] = ['manager']) => ({ user: { id: 'u', email: 'a@x.example', roles }, db: {} as never, env: {}, path: '/home' }) as unknown as AskCtx;
const rec: SourceItem = { kind: 'record', id: 'acc1', label: 'Northwind Lending', href: '/crm/accounts/acc1', data: { name: 'Northwind Lending' } };
const email: SourceItem = { kind: 'email', id: 'm1', label: 'Intro call · priya@example.com', data: { text: 'Can we talk?' } };

const platform: AskSource = {
  name: 'platform', about: 'records', access: () => true, unavailableNote: 'records note',
  tools: [{ name: 'search_accounts', description: 'd', input: z.object({}) as never, run: async () => [rec] }],
};
const gmail = (opts: { down?: boolean; allowed?: boolean } = {}): AskSource => ({
  name: 'gmail', about: 'email', access: () => opts.allowed ?? true, unavailableNote: 'Email is unavailable right now; this answer uses app records only.',
  tools: [{ name: 'list_emails', description: 'd', input: z.object({}) as never, run: async () => { if (opts.down) throw new SourceUnavailableError('Gmail read failed: 500'); return [email]; } }],
  summaryItems: async (_c, ids) => { if (opts.down) throw new SourceUnavailableError('Gmail read failed: 500'); return [email].filter((m) => ids.includes(m.id)); },
});

/** Fake LLM: calls every offered tool once, then answers citing every key it got. Records what it was offered. */
function fakeLLM() {
  const seen: { tools: string[]; turns: number; json: number } = { tools: [], turns: 0, json: 0 };
  const llm = {
    async generateWithTools(a: GenerateWithToolsArgs) {
      seen.tools = a.tools.map((t) => t.name);
      seen.turns = a.turns.length;
      const outs = await Promise.all(a.tools.map((t) => a.runTool(t.name, {})));
      const keys = JSON.stringify(outs).match(/"key":"[RE]\d+"/g)?.map((k) => k.slice(7, -1)) ?? [];
      return { text: `Answer ${keys.map((k) => `[${k}]`).join(' ')}`, calls: [], usage: {} as never };
    },
    async generateJson() {
      seen.json++;
      return { data: { answer: 'One email asks for a call.', used: ['E1'] }, usage: {} as never };
    },
  };
  return { llm: llm as unknown as ReturnType<AnswerDeps['llm']>, seen };
}
const input = (o: Record<string, unknown> = {}) => askInput.parse({ question: 'What is new?', path: '/home', ...o });

test('Gmail down: still answers from app records, adds the fixed note, leaks no error text', async () => {
  const { llm } = fakeLLM();
  const logs: string[] = [];
  const out = await answerAsk(input(), { ctx: ctx(), sources: [platform, gmail({ down: true })], llm: () => llm, log: (m) => logs.push(m) });
  assert.deepEqual(out.used, [{ kind: 'record', label: 'Northwind Lending', href: '/crm/accounts/acc1' }]);
  assert.deepEqual(out.notes, ['Email is unavailable right now; this answer uses app records only.']);
  assert.ok(!JSON.stringify(out).includes('500'));
  assert.ok(logs.some((l) => l.includes('Gmail read failed')));
});

test('both sources: records and emails come back as sources', async () => {
  const { llm } = fakeLLM();
  const out = await answerAsk(input({ history: [{ question: 'q', answer: 'a' }] }), { ctx: ctx(), sources: [platform, gmail()], llm: () => llm, log: () => {} });
  assert.deepEqual(out.used.map((u) => u.kind), ['record', 'email']);
  assert.deepEqual(out.notes, []);
});

test('no mail access: no email tools are offered, plain Ask still answers', async () => {
  const { llm, seen } = fakeLLM();
  const out = await answerAsk(input(), { ctx: ctx(['seller']), sources: [platform, gmail({ allowed: false })], llm: () => llm, log: () => {} });
  assert.deepEqual(seen.tools, ['search_accounts']);
  assert.equal(out.used.length, 1);
});

test('the last turns are sent to the model', async () => {
  const { llm, seen } = fakeLLM();
  await answerAsk(input({ history: [{ question: 'q1', answer: 'a1' }, { question: 'q2', answer: 'a2' }] }), { ctx: ctx(), sources: [platform], llm: () => llm, log: () => {} });
  assert.equal(seen.turns, 5);
});

const platformUpd: AskSource = {
  ...platform,
  summaryItems: async (_c, ids, cursor) => [{ kind: 'record' as const, id: 'reply:r1', label: 'Reply: interested · Northwind', href: '/inbox?item=a1', data: { kind: 'reply', cursor } }].filter((i) => ids.includes(i.id)),
};
const sum = (...s: { source: string; ids: string[]; cursor?: string }[]) => input({ question: 'ignored by the server', summarise: s });

test('summary: one call covers new emails and platform updates, with keys per kind', async () => {
  const { llm, seen } = fakeLLM();
  const out = await answerAsk(sum({ source: 'gmail', ids: ['m1'] }, { source: 'platform', ids: ['reply:r1'], cursor: '2026-12-01T00:00:00.000Z' }), { ctx: ctx(), sources: [platformUpd, gmail()], llm: () => llm, log: () => {} });
  assert.equal(seen.json, 1); // one model call for both kinds
  assert.deepEqual(out.used, [{ kind: 'email', id: 'm1', label: 'Intro call · priya@example.com' }]); // fake model cites E1
});

test('summary: needs access per source, leaves out a failing source with its note', async () => {
  const { llm } = fakeLLM();
  const deps = (...s: AskSource[]) => ({ ctx: ctx(), sources: s, llm: () => llm, log: () => {} });
  await assert.rejects(answerAsk(sum({ source: 'gmail', ids: ['m1'] }), deps(platformUpd, gmail({ allowed: false }))), (e) => e instanceof AskError && /not turned on/.test(e.message));
  const partial = await answerAsk(sum({ source: 'gmail', ids: ['m1'] }, { source: 'platform', ids: ['reply:r1'] }), deps(platformUpd, gmail({ down: true })));
  assert.deepEqual(partial.notes, ['Email is unavailable right now; the summary leaves it out.']);
  await assert.rejects(answerAsk(sum({ source: 'gmail', ids: ['m1'] }), deps(platformUpd, gmail({ down: true }))), (e) => e instanceof AskError && !/500/.test(e.message));
  await assert.rejects(answerAsk(sum({ source: 'gmail', ids: ['zzz'] }), deps(platformUpd, gmail())), /no longer in the list/);
});

test('when the answer cites nothing, the records the tools returned are still linked as "read"', async () => {
  const llm = {
    async generateWithTools(a: GenerateWithToolsArgs) {
      await a.runTool('search_accounts', {});
      return { text: 'There is one account.', calls: [], usage: {} as never };
    },
    async generateJson() { throw new Error('unused'); },
  } as unknown as ReturnType<AnswerDeps['llm']>;
  const out = await answerAsk(input(), { ctx: ctx(), sources: [platform], llm: () => llm, log: () => {} });
  assert.deepEqual(out.used, []);
  assert.deepEqual(out.read, [{ kind: 'record', label: 'Northwind Lending', href: '/crm/accounts/acc1' }]);
});
