import type { ToolCallRecord } from './types';

/**
 * Provider-agnostic tool loop (DECISIONS D45). An adapter supplies `next` (one model call, which must pass the budget
 * check, and which keeps its own provider-specific history) and `addResults`. No network and no provider imports here,
 * so the loop is unit tested with a fake model.
 */
export type LoopCall = { id?: string; name: string; args: unknown };
export type LoopStep = { text: string; calls: LoopCall[] };
export type LoopResult = LoopCall & { response: { output: unknown } | { error: string } };
export type LoopModel = {
  /** `mustCall`: this call must return at least one tool call (provider "required"/ANY mode). */
  next(toolsOn: boolean, mustCall?: boolean): Promise<LoopStep>;
  addResults(results: LoopResult[]): void;
};

/** Calls past this in a single round get an error result instead of running. */
export const MAX_CALLS_PER_ROUND = 6;

export class ToolLoopError extends Error {}

export async function runToolLoop(
  model: LoopModel,
  runTool: (name: string, args: unknown) => Promise<unknown>,
  maxRounds: number,
  opts: { requireToolFirst?: boolean } = {},
): Promise<{ text: string; calls: ToolCallRecord[] }> {
  const calls: ToolCallRecord[] = [];
  for (let round = 0; ; round++) {
    const toolsOn = round < maxRounds;
    const step = await model.next(toolsOn, toolsOn && round === 0 && !!opts.requireToolFirst);
    if (!toolsOn || step.calls.length === 0) {
      const text = step.text.trim();
      if (!text) throw new ToolLoopError('The model returned no answer.');
      return { text, calls };
    }
    const results: LoopResult[] = [];
    for (const [i, c] of step.calls.entries()) {
      if (i >= MAX_CALLS_PER_ROUND) {
        results.push({ ...c, response: { error: `Too many tool calls in one round; at most ${MAX_CALLS_PER_ROUND}.` } });
        continue;
      }
      calls.push({ name: c.name, args: c.args });
      try {
        results.push({ ...c, response: { output: await runTool(c.name, c.args) } });
      } catch {
        // runTool returns its own safe { error } results; anything thrown here is unexpected and stays on the server.
        results.push({ ...c, response: { error: 'The tool failed.' } });
      }
    }
    model.addResults(results);
  }
}
