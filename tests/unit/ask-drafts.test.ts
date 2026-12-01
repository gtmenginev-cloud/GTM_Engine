/** Checkpoint D (DECISIONS D50, D51): Ask proposes drafts; only the click creates one, through the existing pipeline. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import { answerAsk, askInput, type AnswerDeps } from '../../lib/ask/core';
import { DraftError, createDraftFromProposal, draftCap, fromAddress, resolveRecipient, type CreateDraftDeps, type DraftProposal } from '../../lib/ask/drafts';
import { draftsSource } from '../../lib/ask/sources/drafts';
import { ToolInputError, type AskCtx, type AskSource } from '../../lib/ask/sources/types';
import { GeminiProvider, RETRY_503, isUnavailable, retry503 } from '../../lib/providers/llm/gemini';
import type { GenerateWithToolsArgs } from '../../lib/providers/llm/types';

const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';
const C1 = '33333333-3333-4333-8333-333333333333';
const P3 = '55555555-5555-4555-8555-555555555555';
const data: Record<string, Record<string, unknown>[]> = {
  people: [
    { id: P1, full_name: 'Priya Nair', title: 'IT Director', email: 'Sender@Example.test', status: 'active', account_id: 'acc1', accounts: { name: 'Northwind Lending' } },
    { id: P2, full_name: 'No Mail', title: null, email: null, status: 'active', account_id: 'acc2', accounts: { name: 'Acme' } },
    { id: P3, full_name: 'Other Person', title: 'CTO', email: 'other@example.test', status: 'active', account_id: 'acc3', accounts: { name: 'Acme' } },
  ],
  campaigns: [{ id: C1, name: 'OutSystems Exit · wave 3', status: 'active' }],
  campaign_accounts: [],
};
/** Fake ReadDb: eq / ilike (case-insensitive equality, escapes removed) / neq / order / limit over the rows above. */
const db = {
  select(table: string) {
    let rows = [...(data[table] ?? [])];
    const b = {
      eq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] === v); return b; },
      neq: (c: string, v: unknown) => { rows = rows.filter((r) => r[c] !== v); return b; },
      ilike: (c: string, v: string) => { rows = rows.filter((r) => String(r[c] ?? '').toLowerCase() === v.replace(/\\(.)/g, '$1').toLowerCase()); return b; },
      order: () => b,
      limit: (n: number) => Promise.resolve({ data: rows.slice(0, n), error: null }),
    };
    return b;
  },
} as never;
const mails = async () => [
  { id: 'm1', from: 'Priya Nair <sender@example.test>', subject: 'Legacy app migration – intro call?' },
  { id: 'm2', from: 'Stranger <stranger@example.test>', subject: 'Hello' },
];

test('From addresses are parsed strictly', () => {
  assert.equal(fromAddress('Priya Nair <Sender@Example.test>'), 'sender@example.test');
  assert.equal(fromAddress('sender@example.test'), 'sender@example.test');
  assert.equal(fromAddress('Priya <not an address>'), null);
  assert.equal(draftCap({}), 10);
  assert.equal(draftCap({ ASK_DRAFTS_PER_DAY: '500' }), 50);
});

test('recipient: a CRM person, or the sender of a listed email only when it matches a CRM person', async () => {
  assert.equal((await resolveRecipient(db, null, { personId: P1 })).recipient.name, 'Priya Nair');
  const r = await resolveRecipient(db, mails, { replyToEmailId: 'm1' });
  assert.deepEqual([r.recipient.personId, r.replyTo?.id], [P1, 'm1']);
  await assert.rejects(resolveRecipient(db, mails, { replyToEmailId: 'm2' }), (e) => e instanceof ToolInputError && /not a CRM person/.test(e.message));
  await assert.rejects(resolveRecipient(db, mails, { replyToEmailId: 'zz' }), /No email with id/);
  await assert.rejects(resolveRecipient(db, null, { replyToEmailId: 'm1' }), /Email is not turned on/);
  await assert.rejects(resolveRecipient(db, null, { personId: P2 }), /no email address/);
  await assert.rejects(resolveRecipient(db, mails, { personId: P3, replyToEmailId: 'm1' }), /not the sender/);
  await assert.rejects(resolveRecipient(db, null, {}), /Give person_id/);
});

test('the model cannot pass a free-form address: the tool takes only person_id or reply_to_email_id', () => {
  const shape = Object.keys((draftsSource.tools[0].input as unknown as z.ZodObject<z.ZodRawShape>).shape);
  assert.deepEqual(shape.sort(), ['campaign_id', 'key_points', 'person_id', 'purpose', 'reply_to_email_id']);
  assert.ok(!draftsSource.access({ user: { id: 'u', email: 'a@x', roles: ['seller'] } } as unknown as AskCtx));
});

function deps(over: Partial<CreateDraftDeps> = {}) {
  const calls = { store: [] as unknown[], record: [] as unknown[] };
  const d: CreateDraftDeps = {
    db, listMails: mails, cap: 3, countToday: async () => 0, recentPending: async () => null,
    store: async (a) => { calls.store.push(a); return { artifactId: 'art1', guards: [{ guard: 'banned_phrases', result: 'pass', detail: null }, { guard: 'citations', result: 'fail', detail: 'uncited claim' }] }; },
    record: async (x) => { calls.record.push(x); },
    ...over,
  };
  return { d, calls };
}
const click = { personId: P1, campaignId: C1, replyToEmailId: 'm1', subject: 'Re: intro call', body: 'Hi Priya, happy to talk next Tuesday about the migration.', reason: 'Reply' };

test('the click uses the existing pipeline once and records one event', async () => {
  const { d, calls } = deps();
  const r = await createDraftFromProposal(click, d);
  assert.equal(calls.store.length, 1);
  assert.deepEqual(calls.store[0], { campaignId: C1, accountId: 'acc1', personId: P1, subject: click.subject, body: click.body });
  assert.deepEqual(calls.record, [{ artifactId: 'art1', personId: P1, campaignId: C1, replyTo: true, reason: 'Reply' }]);
  assert.deepEqual([r.guardsRun, r.guardsFailed, r.remainingToday], [2, ['citations: uncited claim'], 2]);
});

test('the click is refused at the daily cap, for duplicates, a changed recipient, or a campaign the user cannot see', async () => {
  for (const [over, input, re] of [
    [{ countToday: async () => 3 }, click, /Daily limit reached: 3/],
    [{ recentPending: async () => 'art0' }, click, /already in the Inbox/],
    [{}, { ...click, personId: P3 }, /not the sender/],
    [{}, { ...click, campaignId: '44444444-4444-4444-8444-444444444444' }, /Pick a campaign/],
    [{}, { ...click, body: 'short' }, /./],
  ] as const) {
    const { d, calls } = deps(over as Partial<CreateDraftDeps>);
    await assert.rejects(createDraftFromProposal(input as typeof click, d), (e) => e instanceof DraftError && re.test(e.message));
    assert.equal(calls.store.length, 0);
    assert.equal(calls.record.length, 0);
  }
});

test('Ask returns a proposal and creates nothing; one proposal per question', async () => {
  const proposal: DraftProposal = { personId: P1, recipientLabel: 'Priya Nair', campaignId: null, campaigns: [], subject: 's', body: 'b', reason: 'r' };
  const src: AskSource = {
    name: 'drafts', about: 'd', access: () => true, unavailableNote: 'n',
    tools: [{ name: 'propose_email_draft', description: 'd', input: z.object({}) as never, run: async (ctx) => { const n = ctx.proposeDraft!(proposal); return [{ kind: 'record', id: `draft:${n}`, label: 'Draft to Priya Nair', data: {} }]; } }],
  };
  const results: unknown[] = [];
  const llm = {
    async generateWithTools(a: GenerateWithToolsArgs) {
      results.push(await a.runTool('propose_email_draft', {}), await a.runTool('propose_email_draft', {}));
      return { text: 'A draft to Priya Nair is ready for your review.', calls: [], usage: {} as never };
    },
    async generateJson() { throw new Error('unused'); },
  } as unknown as ReturnType<AnswerDeps['llm']>;
  const ctx = { user: { id: 'u', email: 'a@x', roles: ['campaigns'] }, db, env: {}, path: '/' } as unknown as AskCtx;
  const out = await answerAsk(askInput.parse({ question: 'Draft a reply', path: '/' }), { ctx, sources: [src], llm: () => llm, log: () => {} });
  assert.deepEqual(out.drafts, [proposal]);
  assert.match(JSON.stringify(results[1]), /One draft per question/);
  assert.deepEqual(out.used, []); // the draft itself is not a source chip
});

test('D50: a 503 from the drafting model falls back once to the extract model; other tasks and errors do not', async () => {
  assert.ok(isUnavailable(new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}')));
  assert.ok(!isUnavailable(new Error('{"error":{"code":429}}')));
  const models: string[] = [];
  const ai = {
    models: {
      generateContent: async ({ model }: { model: string }) => {
        models.push(model);
        if (model === 'draft-m') throw new Error('{"error":{"code":503,"message":"high demand","status":"UNAVAILABLE"}}');
        return { text: JSON.stringify({ ok: true }), usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } };
      },
    },
  };
  // Fake service-role client for checkBudget/recordSpend: no kill switch, no budgets, spend insert succeeds.
  const chain: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'gte', 'insert']) chain[m] = () => chain;
  chain.single = async () => ({ data: { kill_switch: false, jobs_paused: false }, error: null });
  chain.then = (res: (v: unknown) => unknown) => res({ data: [], error: null });
  const meter = { db: { from: () => chain } as never, hardCap: true };
  process.env.GEMINI_MODEL_DRAFT = 'draft-m';
  process.env.GEMINI_MODEL_EXTRACT = 'extract-m';
  RETRY_503.delayMs = 0;
  const p = new GeminiProvider(meter, ai as never);
  const r = await p.generateJson({ task: 'draft', label: 't', system: 's', prompt: 'p', schema: z.object({ ok: z.boolean() }) });
  assert.deepEqual(models, ['draft-m', 'draft-m', 'extract-m']); // one retry of the drafting model, then the fallback
  assert.equal(r.usage.model, 'extract-m');
  models.length = 0;
  await assert.rejects(p.generateJson({ task: 'classify', label: 't', system: 's', prompt: 'p', schema: z.object({ ok: z.boolean() }) }).then(() => { throw new Error('no 503 here'); }), /no 503 here/);
  assert.deepEqual(models, ['extract-m']);
});

test('D50: a 503 is retried once after a short wait; other errors are not retried', async () => {
  RETRY_503.delayMs = 0;
  let n = 0;
  assert.equal(await retry503(async () => { if (n++ === 0) throw new Error('{"error":{"code":503}}'); return 'ok'; }), 'ok');
  assert.equal(n, 2);
  n = 0;
  await assert.rejects(retry503(async () => { n++; throw new Error('{"error":{"code":429}}'); }), /429/);
  assert.equal(n, 1);
  n = 0;
  await assert.rejects(retry503(async () => { n++; throw new Error('{"error":{"code":503}}'); }), /503/);
  assert.equal(n, 2);
});
