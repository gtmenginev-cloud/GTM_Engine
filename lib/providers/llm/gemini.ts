import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { checkBudget, recordSpend } from '@/lib/budget/check';
import { geminiUsd } from '@/lib/budget/prices';
import { MissingKeyError, type Meter } from '../meter';
import { LLMInvalidOutputError, type GenerateJsonArgs, type LLMProvider, type LLMTask, type LLMUsage } from './types';

/**
 * Gemini adapter (DECISIONS D3). Model IDs come from env; defaults are the current stable IDs read from the
 * Gemini models page on 29 Nov 2026. Free tier: only public web content and synthetic data are sent (CLAUDE.md).
 */
export function geminiModel(task: LLMTask) {
  return task === 'draft'
    ? process.env.GEMINI_MODEL_DRAFT || 'gemini-3.8-flash'
    : process.env.GEMINI_MODEL_EXTRACT || 'gemini-3.5-flash-lite';
}

/** Rough pre-call estimate: 4 characters per token, output cap. Used only for budget.check. */
export const estimateTokens = (chars: number) => Math.ceil(chars / 4);

export class GeminiProvider implements LLMProvider {
  private ai: GoogleGenAI;
  constructor(private meter: Meter) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new MissingKeyError('GEMINI_API_KEY');
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generateJson<T extends z.ZodType>(args: GenerateJsonArgs<T>): Promise<{ data: z.infer<T>; usage: LLMUsage }> {
    const model = geminiModel(args.task);
    const jsonSchema = z.toJSONSchema(args.schema);
    const usage: LLMUsage = { model, inputTokens: 0, outputTokens: 0, estUsd: 0, attempts: 0 };
    let prompt = args.prompt;
    let lastRaw: string | undefined;
    let lastErr = '';

    for (let attempt = 1; attempt <= 2; attempt++) {
      const estIn = estimateTokens(args.system.length + prompt.length);
      await checkBudget(this.meter.db, 'gemini', geminiUsd(model, estIn, 2000), this.meter, { hardCap: this.meter.hardCap });
      const res = await this.ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: args.system,
          temperature: args.temperature ?? 0.2,
          responseMimeType: 'application/json',
          responseJsonSchema: jsonSchema,
          maxOutputTokens: 4096,
        },
      });
      usage.attempts = attempt;
      const inT = res.usageMetadata?.promptTokenCount ?? estIn;
      const outT = (res.usageMetadata?.candidatesTokenCount ?? 0) + (res.usageMetadata?.thoughtsTokenCount ?? 0);
      const usd = geminiUsd(model, inT, outT);
      usage.inputTokens += inT;
      usage.outputTokens += outT;
      usage.estUsd += usd;
      await recordSpend(this.meter.db, 'gemini', inT + outT, usd, `${args.label} (${model}, attempt ${attempt})`, this.meter);

      lastRaw = res.text;
      try {
        const parsed = args.schema.safeParse(JSON.parse(lastRaw ?? ''));
        if (parsed.success) return { data: parsed.data, usage };
        lastErr = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      } catch (e) {
        lastErr = `Not valid JSON: ${(e as Error).message}`;
      }
      prompt = `${args.prompt}\n\nYour previous answer did not match the required JSON schema (${lastErr}). Return only JSON that matches the schema exactly.`;
    }
    throw new LLMInvalidOutputError(`Gemini returned invalid output twice: ${lastErr}`, lastRaw);
  }
}
