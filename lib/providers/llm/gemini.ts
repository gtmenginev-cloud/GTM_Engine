import 'server-only';
import { FunctionCallingConfigMode, GoogleGenAI, type Content } from '@google/genai';
import { z } from 'zod';
import { checkBudget, recordSpend } from '@/lib/budget/check';
import { geminiUsd } from '@/lib/budget/prices';
import { MissingKeyError, type Meter } from '../meter';
import { ToolLoopError, runToolLoop, type LoopModel } from './tool-loop';
import {
  LLMInvalidOutputError,
  type GenerateJsonArgs,
  type GenerateWithToolsArgs,
  type ToolCallingLLM,
  type LLMTask,
  type LLMUsage,
  type ToolCallRecord,
} from './types';

/**
 * Gemini adapter (DECISIONS D3). Model IDs come from env; defaults are the current stable IDs read from the
 * Gemini models page on 29 Nov 2026. Free tier: only public web content and synthetic data are sent (CLAUDE.md).
 */
export function geminiModel(task: LLMTask) {
  return task === 'draft'
    ? process.env.GEMINI_MODEL_DRAFT || 'gemini-3.8-flash'
    : process.env.GEMINI_MODEL_EXTRACT || 'gemini-3.5-flash-lite';
}

/** A provider "model unavailable / overloaded" error (HTTP 503 or status UNAVAILABLE), as the SDK reports it in the message. */
export function isUnavailable(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String(e);
  const status = (e as { status?: unknown } | null)?.status;
  return status === 503 || /"code"\s*:\s*503|\bUNAVAILABLE\b/.test(msg);
}

/** Wait before the one retry of a 503; tests set it to 0. */
export const RETRY_503 = { delayMs: 1500 };
/**
 * One retry of a model call that failed with 503 (overloaded), after a short wait (D50). A failed 503 call uses no
 * tokens, so the budget check made before the first try still covers the retry. Any other error is thrown at once.
 */
export async function retry503<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (!isUnavailable(e)) throw e;
    await new Promise((r) => setTimeout(r, RETRY_503.delayMs));
    return call();
  }
}

/** Rough pre-call estimate: 4 characters per token, output cap. Used only for budget.check. */
export const estimateTokens = (chars: number) => Math.ceil(chars / 4);

type GenAiModels = Pick<GoogleGenAI['models'], 'generateContent'>;
/** Budget hooks around every model call: `before` must throw to stop the call (checkBudget), `after` records spend. */
type CallHooks = { before(estInputTokens: number): Promise<void>; after(inputTokens: number, outputTokens: number, attempt: number): Promise<void> };

/**
 * One Gemini conversation for the generic tool loop. Function calling as in @google/genai 3.6.1 (dist/genai.d.ts and
 * its README "Function Calling", read 1 Dec 2026): tools are `functionDeclarations` with `parametersJsonSchema`;
 * `functionCallingConfig.mode` AUTO or NONE; calls come back in `response.functionCalls`; the model's own `Content`
 * is appended unchanged (it can carry `thoughtSignature`), then the results as a user `Content` of `functionResponse`
 * parts, exactly as the SDK's own automatic loop does.
 */
export function geminiLoopModel(models: GenAiModels, model: string, args: Pick<GenerateWithToolsArgs, 'system' | 'turns' | 'tools' | 'temperature'>, hooks: CallHooks): LoopModel {
  const contents: Content[] = args.turns.map((t) => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.text }] }));
  const declarations = args.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters }));
  let attempt = 0;
  return {
    async next(toolsOn, mustCall) {
      attempt++;
      await hooks.before(estimateTokens(args.system.length + JSON.stringify(contents).length + (toolsOn ? JSON.stringify(declarations).length : 0)));
      const res = await retry503(() => models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: args.system,
          temperature: args.temperature ?? 0.2,
          maxOutputTokens: 2048,
          ...(declarations.length && {
            tools: [{ functionDeclarations: declarations }],
            toolConfig: { functionCallingConfig: { mode: !toolsOn ? FunctionCallingConfigMode.NONE : mustCall ? FunctionCallingConfigMode.ANY : FunctionCallingConfigMode.AUTO } },
          }),
        },
      }));
      await hooks.after(res.usageMetadata?.promptTokenCount ?? 0, (res.usageMetadata?.candidatesTokenCount ?? 0) + (res.usageMetadata?.thoughtsTokenCount ?? 0), attempt);
      const content = res.candidates?.[0]?.content;
      if (content) contents.push(content);
      const text = (content?.parts ?? []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
      return { text, calls: (res.functionCalls ?? []).map((c) => ({ id: c.id, name: c.name ?? '', args: c.args ?? {} })) };
    },
    addResults(results) {
      contents.push({ role: 'user', parts: results.map((r) => ({ functionResponse: { id: r.id, name: r.name, response: r.response } })) });
    },
  };
}

export class GeminiProvider implements ToolCallingLLM {
  private ai: Pick<GoogleGenAI, 'models'>;
  /** `ai` is injectable for unit tests only; normally the client is built from GEMINI_API_KEY. */
  constructor(private meter: Meter, ai?: Pick<GoogleGenAI, 'models'>) {
    if (ai) {
      this.ai = ai;
      return;
    }
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new MissingKeyError('GEMINI_API_KEY');
    this.ai = new GoogleGenAI({ apiKey });
  }

  async generateWithTools(args: GenerateWithToolsArgs): Promise<{ text: string; calls: ToolCallRecord[]; usage: LLMUsage }> {
    const model = geminiModel(args.task);
    const usage: LLMUsage = { model, inputTokens: 0, outputTokens: 0, estUsd: 0, attempts: 0 };
    const loop = geminiLoopModel(this.ai.models, model, args, {
      before: async (estIn) => {
        await checkBudget(this.meter.db, 'gemini', geminiUsd(model, estIn, 2048), this.meter, { hardCap: this.meter.hardCap });
      },
      after: async (inT, outT, attempt) => {
        const usd = geminiUsd(model, inT, outT);
        usage.attempts = attempt;
        usage.inputTokens += inT;
        usage.outputTokens += outT;
        usage.estUsd += usd;
        await recordSpend(this.meter.db, 'gemini', inT + outT, usd, `${args.label} (${model}, call ${attempt})`, this.meter);
      },
    });
    try {
      const { text, calls } = await runToolLoop(loop, args.runTool, args.maxRounds, { requireToolFirst: args.requireToolFirst });
      return { text, calls, usage };
    } catch (e) {
      if (e instanceof ToolLoopError) throw new LLMInvalidOutputError(e.message, undefined);
      throw e;
    }
  }

  async generateJson<T extends z.ZodType>(args: GenerateJsonArgs<T>): Promise<{ data: z.infer<T>; usage: LLMUsage }> {
    let model = geminiModel(args.task);
    const jsonSchema = z.toJSONSchema(args.schema);
    const usage: LLMUsage = { model, inputTokens: 0, outputTokens: 0, estUsd: 0, attempts: 0 };
    let prompt = args.prompt;
    let lastRaw: string | undefined;
    let lastErr = '';

    for (let attempt = 1; attempt <= 2; attempt++) {
      const estIn = estimateTokens(args.system.length + prompt.length);
      await checkBudget(this.meter.db, 'gemini', geminiUsd(model, estIn, 2000), this.meter, { hardCap: this.meter.hardCap });
      const call = () => retry503(() =>
        this.ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction: args.system,
            temperature: args.temperature ?? 0.2,
            responseMimeType: 'application/json',
            responseJsonSchema: jsonSchema,
            maxOutputTokens: 4096,
          },
        }));
      let res: Awaited<ReturnType<typeof call>>;
      try {
        res = await call();
      } catch (e) {
        // D50: the drafting model answered every free-tier call with 503 "high demand" on 1 Dec. A draft then falls back
        // once to the extract model (after its own budget check) instead of failing; the fallback is logged.
        const fallback = geminiModel('extract');
        if (args.task !== 'draft' || model === fallback || !isUnavailable(e)) throw e;
        console.warn(`[llm] ${model} unavailable (503); "${args.label}" falls back to ${fallback} (D50)`);
        model = fallback;
        usage.model = fallback;
        await checkBudget(this.meter.db, 'gemini', geminiUsd(model, estIn, 2000), this.meter, { hardCap: this.meter.hardCap });
        res = await call();
      }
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
