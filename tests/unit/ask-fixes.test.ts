/** Checkpoint C regressions (DECISIONS D48): email ids, get_email, get_updates, first-round tool call, citations, static engines. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { activeTools, answerAsk, askInput, askSystem, citedSources, toolRunner, type AnswerDeps } from '../../lib/ask/core';
import { makeGmailSource } from '../../lib/ask/sources/gmail';
import { STATIC_NOTE, platformSource } from '../../lib/ask/sources/platform';
import type { AskCtx, AskSource, SourceItem } from '../../lib/ask/sources/types';
import { PLATFORM_BRIEF } from '../../lib/mail/inbox-query';
import { runToolLoop, type LoopModel } from '../../lib/providers/llm/tool-loop';
import { geminiLoopModel } from '../../lib/providers/llm/gemini';
import { LLMInvalidOutputError, type GenerateWithToolsArgs } from '../../lib/providers/llm/types';

const on = { EMAIL_CHAT_ENABLED: 'true', EMAIL_CHAT_USERS: 'a@x.example' };
const ctx = (roles = ['campaigns'], db: unknown = {}) => ({ user: { id: 'me', email: 'a@x.example', roles }, db, env: on, path: '/home' }) as unknown as AskCtx;
const meta = { id: '1a22e332f5ed8e91', from: 'Test Sender <sender@example.test>', subject: 'Legacy app migration – intro call?', receivedAt: '2026-11-30T20:43:56.000Z' };
const gmail = (o: { down?: boolean } = {}) =>
  makeGmailSource({
    listMailMeta: (async () => { if (o.down) throw new Error('Gmail read failed: 500'); return { scope: { scope: 'label', label: 'gtm-test' }, mails: [meta] }; }) as never,
    getMailBodies: (async (ids: string[]) => (ids.includes(meta.id) ? [{ ...meta, text: 'Hi, can we talk next Tuesday or Wednesday about moving off OutSystems?' }] : [])) as never,
  });

test('list_emails gives the model each email id, and get_email with that id returns the text', async () => {
  const c = ctx();
  const { byName } = activeTools([gmail()], c);
  const run = toolRunner(c, byName, () => {});
  const listed = (await run.runTool('list_emails', {})) as { items: { key: string; id: string; subject: string }[] };
  assert.equal(listed.items[0].id, meta.id); // was missing before, so get_email could not be called with a real id
  const got = (await run.runTool('get_email', { email_id: listed.items[0].id })) as { items: { key: string; text: string }[] };
  assert.match(got.items[0].text, /Tuesday or Wednesday/);
  assert.equal(got.items[0].key, listed.items[0].key); // same email, same citation key
});

test('get_email with an id that is not in the list returns a clear error, not an empty result', async () => {
  const c = ctx();
  const run = toolRunner(c, activeTools([gmail()], c).byName, () => {});
  assert.match(JSON.stringify(await run.runTool('get_email', { email_id: 'abc123' })), /No email with id \\"abc123\\" in the list. Call list_emails/);
});

const platformUpd: AskSource = {
  name: 'platform', about: 'records', access: () => true, tools: [], unavailableNote: 'Some app records could not be read right now.',
  checkUpdates: async () => ({ items: [{ id: 'signal:s1', kind: 'signal', title: 'Signal: funding', subtitle: 'Acme Lending', at: '2026-12-01T09:00:00.000Z', href: '/crm/accounts/a1' }] }),
};

test('get_updates returns what the poll lists: emails of any date and platform updates', async () => {
  const c = ctx();
  const { byName } = activeTools([platformUpd, gmail()], c);
  assert.ok(byName.has('get_updates'));
  const run = toolRunner(c, byName, () => {});
  const out = (await run.runTool('get_updates', {})) as { items: { key: string; id: string; type: string }[] };
  assert.deepEqual(out.items.map((i) => [i.key, i.id, i.type]), [['R1', 'signal:s1', 'signal'], ['E1', meta.id, 'email']]);
});

test('get_updates: a failing source is reported unavailable and the others still answer', async () => {
  const c = ctx();
  const logs: string[] = [];
  const run = toolRunner(c, activeTools([platformUpd, gmail({ down: true })], c).byName, (m) => logs.push(m), undefined, [platformUpd, gmail({ down: true })]);
  const out = (await run.runTool('get_updates', {})) as { items: unknown[] };
  assert.equal(out.items.length, 1);
  assert.deepEqual([...run.unavailable].map((s) => s.name), ['gmail']);
  assert.ok(logs.some((l) => l.includes('Gmail read failed')));
});

test('the first model call must call a tool; Gemini gets mode ANY only on that call', async () => {
  const seen: [boolean, boolean | undefined][] = [];
  const steps = [{ text: '', calls: [{ name: 'get_updates', args: {} }] }, { text: 'done', calls: [] }];
  const model: LoopModel = { next: async (t, m) => { seen.push([t, m]); return steps.shift()!; }, addResults: () => {} };
  await runToolLoop(model, async () => ({}), 4, { requireToolFirst: true });
  assert.deepEqual(seen, [[true, true], [true, false]]);

  const modes: unknown[] = [];
  const responses = [
    { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'get_updates', args: {} } }] } }], functionCalls: [{ name: 'get_updates', args: {} }] },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] } }] },
  ];
  const fake = { generateContent: async (r: { config: { toolConfig?: { functionCallingConfig: { mode: string } } } }) => { modes.push(r.config.toolConfig?.functionCallingConfig.mode); return responses.shift() as never; } };
  const loop = geminiLoopModel(fake as never, 'm', { system: 's', turns: [{ role: 'user', text: 'q' }], tools: [{ name: 'get_updates', description: 'd', parameters: { type: 'object' } }] }, { before: async () => {}, after: async () => {} });
  await runToolLoop(loop, async () => ({}), 4, { requireToolFirst: true });
  assert.deepEqual(modes, ['ANY', 'AUTO']);
});

test('items an answer relies on are cited even when the model names them without a key', () => {
  const keyed = new Map<string, SourceItem>([
    ['E1', { kind: 'email', id: meta.id, label: `${meta.subject} · ${meta.from}`, names: [meta.subject], data: {} }],
    ['R1', { kind: 'record', id: 'a1', label: 'Northwind Lending', href: '/crm/accounts/a1', data: {} }],
    ['R2', { kind: 'record', id: 'r1', label: 'Reply · Acme', href: '/inbox?item=x', data: {} }],
    ['R3', { kind: 'record', id: 'c1', label: 'OutSystems Exit · wave 3', href: '/outbound/c1', data: {} }],
  ]);
  const out = citedSources('Priya wrote about "Legacy app migration – intro call?" for Northwind Lending. One reply needs handling. Campaign done [R3].', keyed);
  assert.deepEqual(out.used.map((u) => u.label), ['OutSystems Exit · wave 3', `${meta.subject} · ${meta.from}`, 'Northwind Lending']);
  assert.ok(!out.used.some((u) => u.label.startsWith('Reply'))); // the generic word "reply" is not a mention
});

test('when the model reads records but writes no answer, Ask says so and links what it read', async () => {
  const llm = {
    async generateWithTools(a: GenerateWithToolsArgs) {
      assert.equal(a.requireToolFirst, true);
      await a.runTool('get_updates', {});
      throw new LLMInvalidOutputError('The model returned no answer.', undefined);
    },
    async generateJson() { throw new Error('unused'); },
  } as unknown as ReturnType<AnswerDeps['llm']>;
  const out = await answerAsk(askInput.parse({ question: 'What is new?', path: '/home' }), { ctx: ctx(), sources: [platformUpd, gmail()], llm: () => llm, log: () => {} });
  assert.match(out.answer, /could not write an answer/);
  assert.equal(out.read.length, 2);
});

/** Fake ReadDb returning empty results for every query (the static tool and loaders must still answer). */
function emptyDb() {
  const b: Record<string, unknown> = {};
  for (const m of ['eq', 'is', 'in', 'order', 'limit', 'gt', 'gte', 'lte', 'ilike', 'or', 'like']) b[m] = () => b;
  b.then = (res: (v: unknown) => unknown) => res({ data: [], count: 0, error: null });
  return { select: () => b };
}

test('static engines are reported as static sample data, with the same numbers the screens show', async () => {
  const t = platformSource.tools.find((x) => x.name === 'static_engines')!;
  const items = await t.run(ctx(['campaigns'], emptyDb()), {});
  assert.deepEqual(items.map((i) => i.label), ['Inbound (static mockup)', 'Content and social (static mockup)', 'Referrals engine (static mockup)']);
  for (const i of items) assert.equal(i.data.note, STATIC_NOTE);
  assert.match(String(items[0].data.home_card), /Inbound leads 3 new/);
  assert.equal(items[1].data.post_drafts_in_database, 0);
});

test('the Home task queue tool marks the sample inbound lead as static; data health comes from the database', async () => {
  const q = platformSource.tools.find((x) => x.name === 'home_task_queue')!;
  const tasks = await q.run(ctx(['campaigns'], emptyDb()), {});
  const lead = tasks.find((x) => x.data.type === 'Lead')!;
  assert.equal(lead.data.static, true);
  assert.match(String(lead.data.title), /Corbin Health/);
  const h = platformSource.tools.find((x) => x.name === 'crm_data_health')!;
  assert.deepEqual((await h.run(ctx(['campaigns'], emptyDb()), {}))[0].data, { duplicateAccounts: 0, bouncedContacts: 0, pastClients: 0, championsMoved: 0 });
});

test('the platform brief and system prompt say which engines are static', () => {
  assert.match(PLATFORM_BRIEF, /Static mockups with sample numbers[^.]*Inbound engine/);
  assert.match(askSystem([]), /Items marked static are sample numbers/);
  assert.match(askSystem([]), /call get_updates first/);
  void z;
});

test('tool names and unknown bracket markers are stripped from answers (D49)', () => {
  const keyed = new Map<string, SourceItem>([['R1', { kind: 'record', id: 'a1', label: 'Acme Lending', href: '/crm/accounts/a1', data: {} }]]);
  const out = citedSources('Found 2 accounts [search_accounts] via [list_emails.v2] and [I1, X2] [R1]. See [sic] too.', keyed);
  assert.equal(out.answer, 'Found 2 accounts via and. See too.');
  assert.deepEqual(out.used.map((u) => u.label), ['Acme Lending']);
});

test('referrals: database rows come with the static numbers and win over them (D49)', async () => {
  const rowsBy: Record<string, unknown[]> = {
    referrals: [
      { id: 'r1', referrer_type: 'current_client', status: 'Ask sent', account_id: 'a1', accounts: { name: 'Hazel Goods' } },
      { id: 'r2', referrer_type: 'investor_advisor', status: 'Intro made', account_id: 'a2', accounts: { name: 'Oakmoss Retail' } },
    ],
  };
  const db = {
    select: (table: string) => {
      const b: Record<string, unknown> = {};
      for (const m of ['eq', 'order', 'limit']) b[m] = () => b;
      b.then = (res: (v: unknown) => unknown) => res({ data: rowsBy[table] ?? [], count: 0, error: null });
      return b;
    },
  };
  const t = platformSource.tools.find((x) => x.name === 'static_engines')!;
  const items = await t.run(ctx(['campaigns'], db), {});
  const live = items.filter((i) => i.data.source === 'database');
  assert.deepEqual(live.map((i) => i.label), ['Referral · Hazel Goods · Ask sent', 'Referral · Oakmoss Retail · Intro made']);
  const stat = items.find((i) => i.id === 'static:referrals')!;
  assert.equal(stat.data.live_referral_records, 2);
  assert.match(String(stat.data.prefer), /live referral records/);
  assert.match(askSystem([]), /answer from the database\s+records and mention the sample numbers only as a note/);
  assert.match(platformSource.tools.find((x) => x.name === 'list_referrals')!.description, /any question about referrals/);
});
