import { parseArgs } from 'node:util';
import { RESEARCH_QUEUE_MAX } from '@/lib/integrations/n8n/contract';

/**
 * Start checks for the research worker (PHASE_CLAUDE_RESEARCH.md section 4, DECISIONS D72). The Claude token is a
 * claude.ai login: it may only be used by this local worker, so the worker refuses anything that looks like a deploy.
 * Messages name the variable to set, never its value.
 */
export type Provider = 'claude' | 'gemini';
export type WorkerArgs = { limit: number; dryRun: boolean; provider: Provider };
type Env = Record<string, string | undefined>;

export function parseWorkerArgs(argv: string[]): WorkerArgs | { error: string } {
  let v;
  try {
    v = parseArgs({ args: argv, options: { limit: { type: 'string', default: '3' }, 'dry-run': { type: 'boolean', default: false }, provider: { type: 'string', default: 'claude' } }, strict: true }).values;
  } catch (e) {
    return { error: (e as Error).message };
  }
  const limit = Number(v.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > RESEARCH_QUEUE_MAX) return { error: `--limit must be a whole number from 1 to ${RESEARCH_QUEUE_MAX}` };
  if (v.provider !== 'claude' && v.provider !== 'gemini') return { error: '--provider must be claude or gemini' };
  return { limit, dryRun: Boolean(v['dry-run']), provider: v.provider };
}

/** Reasons not to start; empty means go. */
export function startProblems(env: Env, a: WorkerArgs): string[] {
  const out: string[] = [];
  if (env.VERCEL) out.push('VERCEL is set: this worker runs only in a local codespace, never on Vercel (D72).');
  if (env.NODE_ENV === 'production') out.push('NODE_ENV=production: this worker runs only locally, never in production (D72).');
  if (a.provider === 'claude' && !env.CLAUDE_CODE_OAUTH_TOKEN?.trim()) out.push('CLAUDE_CODE_OAUTH_TOKEN is not set. Add it to .env (from `claude setup-token`).');
  if (a.provider === 'gemini') {
    if (env.GEMINI_PAID !== 'true') out.push('--provider gemini needs GEMINI_PAID=true: n8n accounts are real prospect data and must not go to the free Gemini tier (D65).');
    if (!env.GEMINI_API_KEY?.trim()) out.push('GEMINI_API_KEY is not set.');
  }
  if (!a.dryRun && !(env.N8N_WEBHOOK_BASE_URL?.trim() && env.N8N_WEBHOOK_SECRET?.trim())) out.push('N8N_WEBHOOK_BASE_URL and N8N_WEBHOOK_SECRET are needed for a live run (or use --dry-run).');
  return out;
}
