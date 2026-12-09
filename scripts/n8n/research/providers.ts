import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Options, Query, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

/**
 * Model providers for the LOCAL research worker (PHASE_CLAUDE_RESEARCH.md section 4, DECISIONS D72). This folder is
 * under scripts/, never imported by the Next.js app: CLAUDE_CODE_OAUTH_TOKEN is a claude.ai login and may only be used
 * by the owner's own local worker, never inside the product.
 *
 * - claude: Agent SDK. Research may use WebSearch and WebFetch only; drafting uses no tools. No user, project or local
 *   settings, no MCP servers, no saved session, an empty working folder, turns capped, and a child environment that
 *   carries the token and nothing else secret (no Supabase, n8n or Gemini keys).
 * - gemini: @google/genai with Google Search grounding for research. Only with GEMINI_PAID=true (checked by the CLI).
 */
export type CallKind = 'research' | 'draft';
export type ModelCall<S extends z.ZodType> = { kind: CallKind; system: string; prompt: string; schema: S };
export type ModelReply<T> = { data: T; model: string; sources: string[] };
export interface ResearchModel {
  readonly provider: 'claude' | 'gemini';
  call<S extends z.ZodType>(c: ModelCall<S>): Promise<ModelReply<z.infer<S>>>;
}

/** A failed model call. The message is written here and never carries prompt, output or secret text. */
export class ModelCallError extends Error {}

/** Parses the first JSON object in a model's text answer (tolerates ```json fences and text around it). */
export function parseJsonText(text: string): unknown {
  const t = text.replace(/```(?:json)?/gi, '');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) throw new ModelCallError('the answer had no JSON object');
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    throw new ModelCallError('the answer was not valid JSON');
  }
}

function validate<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new ModelCallError(`the answer did not match the schema (${[...new Set(r.error.issues.map((i) => i.path.join('.') || '(root)'))].slice(0, 5).join(', ')})`);
  return r.data;
}

/** JSON Schema for a zod schema, without the `$schema` key (Claude Code's validator rejects the 2020-12 meta-schema URI). */
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _omit, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _omit;
  return rest;
}

// Claude (Agent SDK) -------------------------------------------------------------------------------------------------

export const RESEARCH_TOOLS = ['WebSearch', 'WebFetch'] as const;
/** Named so they stay off even if a future SDK default changed what `tools: [...]` means. */
export const BLOCKED_TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Glob', 'Grep', 'Task', 'Agent', 'Skill', 'TodoWrite'] as const;
export const MAX_TURNS = { research: 24, draft: 4 } as const;

type Env = Record<string, string | undefined>;
/** Only what the Claude Code child process needs. Everything else in process.env (n8n, Supabase, Gemini keys) stays out. */
export function claudeChildEnv(env: Env): Record<string, string> {
  const keep = ['PATH', 'HOME', 'LANG', 'TMPDIR', 'TERM', 'CLAUDE_CODE_OAUTH_TOKEN'];
  const out: Record<string, string> = { CLAUDE_AGENT_SDK_CLIENT_APP: 'gtm-engine-research-worker/1' };
  for (const k of keep) if (env[k]) out[k] = env[k]!;
  return out;
}

export function claudeOptions(kind: CallKind, system: string, schema: z.ZodType, env: Env, cwd: string): Options {
  const tools = kind === 'research' ? [...RESEARCH_TOOLS] : [];
  return {
    systemPrompt: system,
    tools,
    allowedTools: tools,
    disallowedTools: [...BLOCKED_TOOLS],
    permissionMode: 'dontAsk', // anything not pre-approved above is denied, never prompted
    settingSources: [], // no ~/.claude, .claude/ or CLAUDE.md
    mcpServers: {},
    strictMcpConfig: true,
    persistSession: false,
    maxTurns: MAX_TURNS[kind],
    outputFormat: { type: 'json_schema', schema: jsonSchemaFor(schema) },
    cwd,
    env: claudeChildEnv(env),
    ...(env.CLAUDE_RESEARCH_MODEL?.trim() ? { model: env.CLAUDE_RESEARCH_MODEL.trim() } : {}),
  };
}

type QueryFn = (p: { prompt: string; options?: Options }) => Query | AsyncIterable<SDKMessage>;

export function claudeProvider(deps: { query?: QueryFn; env?: Env } = {}): ResearchModel {
  const env = deps.env ?? process.env;
  // An empty folder: nothing for the session to read, and no project CLAUDE.md.
  const cwd = mkdtempSync(join(tmpdir(), 'gtm-research-'));
  let queryFn = deps.query;
  return {
    provider: 'claude',
    async call(c) {
      queryFn ??= (await import('@anthropic-ai/claude-agent-sdk')).query;
      let model = '';
      let assistantError = '';
      for await (const msg of queryFn({ prompt: c.prompt, options: claudeOptions(c.kind, c.system, c.schema, env, cwd) })) {
        if (msg.type === 'assistant' && msg.error) assistantError = msg.error;
        if (msg.type !== 'result') continue;
        if (msg.subtype !== 'success' || msg.is_error) throw new ModelCallError(`Claude stopped: ${msg.subtype}${assistantError ? ` (${assistantError})` : ''}`);
        model = mainModel(msg.modelUsage) || env.CLAUDE_RESEARCH_MODEL?.trim() || 'claude';
        const data = validate(c.schema, msg.structured_output ?? parseJsonText(msg.result));
        return { data, model, sources: [] };
      }
      throw new ModelCallError(`Claude returned no result${assistantError ? ` (${assistantError})` : ''}`);
    },
  };
}

/** The model that wrote the most output tokens (the main loop, not a helper). */
export function mainModel(usage: Record<string, { outputTokens: number }> | undefined): string {
  const e = Object.entries(usage ?? {}).sort((a, b) => b[1].outputTokens - a[1].outputTokens)[0];
  return e?.[0] ?? '';
}

// Gemini (paid project only) -----------------------------------------------------------------------------------------

type GeminiModels = Pick<GoogleGenAI['models'], 'generateContent'>;

export function geminiProvider(deps: { models?: GeminiModels; env?: Env } = {}): ResearchModel {
  const env = deps.env ?? process.env;
  const models = deps.models ?? new GoogleGenAI({ apiKey: env.GEMINI_API_KEY }).models;
  const model = env.GEMINI_MODEL_DRAFT?.trim() || 'gemini-3.8-flash';
  return {
    provider: 'gemini',
    async call(c) {
      // Search grounding and a response schema are not combined: research answers in JSON text, drafts use the schema.
      const res = await models.generateContent({
        model,
        contents: c.prompt,
        config: c.kind === 'research'
          ? { systemInstruction: c.system, temperature: 0.2, tools: [{ googleSearch: {} }] }
          : { systemInstruction: c.system, temperature: 0.4, responseMimeType: 'application/json', responseJsonSchema: z.toJSONSchema(c.schema) },
      }).catch(() => { throw new ModelCallError('Gemini call failed'); });
      const text = res.text ?? '';
      const data = validate(c.schema, c.kind === 'research' ? parseJsonText(text) : (() => { try { return JSON.parse(text); } catch { return parseJsonText(text); } })());
      const sources = (res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []).map((g) => g.web?.uri ?? '').filter(Boolean);
      return { data, model, sources };
    },
  };
}
