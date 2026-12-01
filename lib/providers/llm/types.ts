import type { z } from 'zod';

export type LLMTask = 'extract' | 'draft' | 'classify';

export type GenerateJsonArgs<T extends z.ZodType> = {
  task: LLMTask;
  system: string;
  prompt: string;
  schema: T;
  /** Short label for the spend ledger. */
  label: string;
  temperature?: number;
};

export type LLMUsage = { model: string; inputTokens: number; outputTokens: number; estUsd: number; attempts: number };

/** A read-only tool the model may call. `parameters` is a JSON Schema object (z.toJSONSchema of the tool's input). */
export type ToolSpec = { name: string; description: string; parameters: unknown };
/** Earlier conversation turns, oldest first. Their text is untrusted data, like tool results. */
export type ChatTurn = { role: 'user' | 'assistant'; text: string };
export type ToolCallRecord = { name: string; args: unknown };

export type GenerateWithToolsArgs = {
  task: LLMTask;
  system: string;
  /** Conversation, oldest first; the last turn is the user's current question. */
  turns: ChatTurn[];
  tools: ToolSpec[];
  /** Runs one tool. Its result, or `{ error }`, goes back to the model. The caller validates the arguments. */
  runTool: (name: string, args: unknown) => Promise<unknown>;
  /** Tool rounds before a final answer is forced, so at most maxRounds + 1 model calls. */
  maxRounds: number;
  /** The first model call must call at least one tool (it cannot answer before reading anything). */
  requireToolFirst?: boolean;
  /** Short label for the spend ledger. */
  label: string;
  temperature?: number;
};

export interface LLMProvider {
  /** Structured output validated with zod. Retries once with the validation error, then throws LLMInvalidOutputError. */
  generateJson<T extends z.ZodType>(args: GenerateJsonArgs<T>): Promise<{ data: z.infer<T>; usage: LLMUsage }>;
}

/** An LLM that can also call tools. Separate from LLMProvider so existing JSON-only fixtures stay valid. */
export interface ToolCallingLLM extends LLMProvider {
  /**
   * Plain-text answer after at most `maxRounds` rounds of tool calls (DECISIONS D45). Every model call passes the
   * budget check first. When the cap is reached one last call is made with tools off, so an answer always comes back.
   */
  generateWithTools(args: GenerateWithToolsArgs): Promise<{ text: string; calls: ToolCallRecord[]; usage: LLMUsage }>;
}

/** Never answered with a template: the caller must surface this failure (GUARDRAILS edge cases). */
export class LLMInvalidOutputError extends Error {
  constructor(message: string, public raw: string | undefined) {
    super(message);
  }
}
