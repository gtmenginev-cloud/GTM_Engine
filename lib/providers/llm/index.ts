import 'server-only';
import type { Meter } from '../meter';
import { GeminiProvider } from './gemini';
import type { ToolCallingLLM } from './types';

/**
 * Picks the LLM adapter from LLM_PROVIDER (DECISIONS D45), so another provider or a paid key can be swapped in by
 * env later without touching callers. Only `gemini` is implemented; an unknown value fails loudly, never silently.
 */
export function getLLM(meter: Meter): ToolCallingLLM {
  const name = (process.env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  if (name === 'gemini') return new GeminiProvider(meter);
  throw new Error(`LLM_PROVIDER "${name}" is not supported. Use "gemini".`);
}
