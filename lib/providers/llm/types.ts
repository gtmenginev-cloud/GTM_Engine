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

export interface LLMProvider {
  /** Structured output validated with zod. Retries once with the validation error, then throws LLMInvalidOutputError. */
  generateJson<T extends z.ZodType>(args: GenerateJsonArgs<T>): Promise<{ data: z.infer<T>; usage: LLMUsage }>;
}

/** Never answered with a template: the caller must surface this failure (GUARDRAILS edge cases). */
export class LLMInvalidOutputError extends Error {
  constructor(message: string, public raw: string | undefined) {
    super(message);
  }
}
