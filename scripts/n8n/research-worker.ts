/**
 * LOCAL ONLY research worker (docs/phases/PHASE_CLAUDE_RESEARCH.md, DECISIONS D72).
 * Takes accounts from n8n's research queue, researches and drafts them with Claude (the owner's Claude Pro login,
 * CLAUDE_CODE_OAUTH_TOKEN) or a paid Gemini project, posts the results back to n8n, then starts n8n's sync.
 *
 *   npm run n8n:research -- --limit 3                  live run, Claude
 *   npm run n8n:research -- --limit 2 --dry-run        synthetic fixture, no n8n calls, prints the would-post bodies
 *   npm run n8n:research -- --provider gemini          only with GEMINI_PAID=true
 *
 * Prints counts only. Never names, emails, draft text, prompts or secrets.
 */
import { existsSync, readFileSync } from 'node:fs';
import { n8nClient } from '@/lib/integrations/n8n/client';
import { claudeProvider, geminiProvider } from './research/providers';
import { errorKind, runBatch } from './research/run';
import { parseWorkerArgs, startProblems } from './research/start';

const FIXTURE = 'tests/fixtures/research-queue.example.json';
/** n8n reveals emails with Apollo while it answers research-result, so that call gets longer than the usual 15 s. */
const N8N_TIMEOUT_MS = 120_000;

const fail = (lines: string[]) => { for (const l of lines) console.error(`Not started: ${l}`); process.exit(1); };

// Checked before and after loading env files: a deploy sets these in the real environment.
const args = parseWorkerArgs(process.argv.slice(2));
if ('error' in args) fail([args.error]);
const a = args as Exclude<typeof args, { error: string }>;
const early = startProblems(process.env, { ...a, provider: 'gemini', dryRun: true }).filter((p) => /^(VERCEL|NODE_ENV)/.test(p));
if (early.length) fail(early);
for (const f of ['.env.local', '.env']) if (existsSync(f)) process.loadEnvFile(f); // existing values win
const problems = startProblems(process.env, a);
if (problems.length) fail(problems);

const model = a.provider === 'claude' ? claudeProvider() : geminiProvider();
const counts = await runBatch({
  model,
  limit: a.limit,
  dryRun: a.dryRun,
  ...(a.dryRun ? { fixture: JSON.parse(readFileSync(FIXTURE, 'utf8')) } : { n8n: n8nClient({ timeoutMs: N8N_TIMEOUT_MS }) }),
  log: (l) => console.log(l),
  // Dry run only, synthetic fixture data: shows what a live run would post.
  printBody: (b) => console.log(`would POST /gtm/research-result:\n${JSON.stringify(b, null, 2)}`),
}).catch((e: Error) => {
  // Our own plain errors carry fixed text; anything else is reported by kind only (no n8n or model text).
  console.error(`Worker stopped: ${e.constructor === Error ? e.message : errorKind(e)}`);
  process.exit(1);
});
if (counts.failed || counts.postErrors || counts.invalidRows) process.exitCode = 2;
