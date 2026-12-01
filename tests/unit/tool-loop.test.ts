import assert from 'node:assert/strict';
import { test } from 'node:test';
import { geminiLoopModel } from '../../lib/providers/llm/gemini';
import { MAX_CALLS_PER_ROUND, ToolLoopError, runToolLoop, type LoopModel, type LoopResult, type LoopStep } from '../../lib/providers/llm/tool-loop';

/** Fake model: plays the given steps in order and records what it was sent. */
function fakeModel(steps: LoopStep[]) {
  const seen = { toolsOn: [] as boolean[], results: [] as LoopResult[][] };
  let i = 0;
  const model: LoopModel = {
    async next(toolsOn) {
      seen.toolsOn.push(toolsOn);
      const s = steps[Math.min(i++, steps.length - 1)];
      return toolsOn ? s : { text: s.text || 'final answer', calls: [] };
    },
    addResults(r) {
      seen.results.push(r);
    },
  };
  return { model, seen };
}
const call = (name: string, args: unknown = {}) => ({ id: `id-${name}`, name, args });

test('the loop stops after maxRounds and forces one final answer with tools off', async () => {
  const { model, seen } = fakeModel([{ text: '', calls: [call('a')] }]);
  const out = await runToolLoop(model, async () => ({ rows: [] }), 4);
  assert.deepEqual(seen.toolsOn, [true, true, true, true, false]); // 5 model calls = 5 budget checks at most
  assert.equal(out.text, 'final answer');
  assert.equal(out.calls.length, 4);
});

test('a direct answer makes a single model call', async () => {
  const { model, seen } = fakeModel([{ text: 'hi', calls: [] }]);
  assert.equal((await runToolLoop(model, async () => null, 4)).text, 'hi');
  assert.equal(seen.toolsOn.length, 1);
});

test('tool errors and extra calls go back to the model as { error }', async () => {
  const many = Array.from({ length: MAX_CALLS_PER_ROUND + 2 }, (_, i) => call(`t${i}`));
  const { model, seen } = fakeModel([{ text: '', calls: [call('boom'), ...many] }, { text: 'done', calls: [] }]);
  await runToolLoop(model, async (name) => {
    if (name === 'boom') throw new Error('secret detail');
    return { ok: true };
  }, 4);
  const r = seen.results[0];
  assert.deepEqual(r[0].response, { error: 'The tool failed.' }); // thrown message is not passed on
  assert.equal(r.length, MAX_CALLS_PER_ROUND + 3); // every call gets a response
  assert.match(JSON.stringify(r.at(-1)!.response), /Too many tool calls/);
});

test('an empty final answer is an error, not a blank reply', async () => {
  const { model } = fakeModel([{ text: '  ', calls: [] }]);
  await assert.rejects(runToolLoop(model, async () => null, 4), ToolLoopError);
});

test('Gemini adapter: budget hook before every call, model content returned unchanged, results as functionResponse', async () => {
  const sent: unknown[] = [];
  const modelContent = { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'kpi_funnel', args: {} }, thoughtSignature: 'sig-123' }] };
  const responses = [
    { candidates: [{ content: modelContent }], functionCalls: [{ id: 'c1', name: 'kpi_funnel', args: {} }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 2 } },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'thinking', thought: true }, { text: 'Answer [R1]' }] } }], usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 3 } },
  ];
  const fake = {
    generateContent: async (req: { contents: unknown; config?: { toolConfig?: unknown } }) => {
      sent.push(JSON.parse(JSON.stringify(req)));
      return responses.shift() as never;
    },
  };
  const hooks: string[] = [];
  const loop = geminiLoopModel(fake as never, 'm', { system: 's', turns: [{ role: 'user', text: 'q' }], tools: [{ name: 'kpi_funnel', description: 'd', parameters: { type: 'object' } }] }, {
    before: async () => { hooks.push('before'); },
    after: async (i, o) => { hooks.push(`after ${i}/${o}`); },
  });
  const out = await runToolLoop(loop, async () => ({ items: [] }), 4);
  assert.equal(out.text, 'Answer [R1]'); // thought parts are not part of the answer
  assert.deepEqual(hooks, ['before', 'after 10/2', 'before', 'after 20/3']);
  const second = sent[1] as { contents: { role: string; parts: Record<string, unknown>[] }[] };
  assert.deepEqual(second.contents[1], modelContent); // thoughtSignature kept
  assert.equal(second.contents[2].role, 'user');
  assert.deepEqual(second.contents[2].parts[0], { functionResponse: { id: 'c1', name: 'kpi_funnel', response: { output: { items: [] } } } });
});

test('Gemini adapter: a budget failure stops before the model is called', async () => {
  let called = false;
  const loop = geminiLoopModel({ generateContent: async () => { called = true; return {} as never; } } as never, 'm', { system: 's', turns: [{ role: 'user', text: 'q' }], tools: [] }, {
    before: async () => { throw new Error('budget'); },
    after: async () => {},
  });
  await assert.rejects(runToolLoop(loop, async () => null, 4), /budget/);
  assert.equal(called, false);
});
