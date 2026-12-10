/**
 * One-company Claude research, DRY RUN ONLY: no n8n, no Apollo, nothing written to GTM Engine (D72: local codespace only).
 *   npx tsx scripts/n8n/research-one.ts <account.json>
 * <account.json> is one research-queue row (same shape as tests/fixtures/research-queue.example.json accounts[]).
 * Prints the result Claude produced: brief, sources, model, contacts and their drafted sequences.
 */
import { existsSync, readFileSync } from 'node:fs';
import { claudeProvider } from './research/providers';
import { runBatch, summary } from './research/run';
import { startProblems } from './research/start';

const args = { limit: 1, dryRun: true, provider: 'claude' as const };
const early = startProblems(process.env, args).filter((p) => /^(VERCEL|NODE_ENV)/.test(p));
if (early.length) { for (const p of early) console.error(`Not started: ${p}`); process.exit(1); }
for (const f of ['.env.local', '.env']) if (existsSync(f)) process.loadEnvFile(f);
const problems = startProblems(process.env, args);
if (problems.length) { for (const p of problems) console.error(`Not started: ${p}`); process.exit(1); }

const base = JSON.parse(readFileSync('tests/fixtures/research-queue.example.json', 'utf8'));
const account = JSON.parse(readFileSync(process.argv[2] ?? '/tmp/one-company.json', 'utf8'));
const t0 = Date.now();
const counts = await runBatch({
  model: claudeProvider(),
  limit: 1,
  dryRun: true,
  fixture: { ...base, accounts: [account] },
  log: (l) => console.log(l),
  printBody: (b) => console.log(`RESULT (would POST to n8n):\n${JSON.stringify(b, null, 2)}`),
});
console.log(summary(counts, true));
console.log(`Took ${Math.round((Date.now() - t0) / 1000)} s`);
