/**
 * npm run evals — runs the 15 golden cases. Exit code 1 if any case fails. Skipped cases (missing API key)
 * are reported as skipped, never as passed. Results are written to eval_runs when a database is configured.
 */
import { createClient } from '@supabase/supabase-js';
import { GeminiProvider } from '../lib/providers/llm/gemini';
import { runEvals } from './cases';

try { process.loadEnvFile?.('.env.local'); } catch { /* optional */ }
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
const db = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
const llm = process.env.GEMINI_API_KEY && db ? new GeminiProvider({ db, hardCap: true }) : null;
const results = await runEvals(llm);
for (const r of results) console.log(`${r.passed === null ? 'SKIP' : r.passed ? 'PASS' : 'FAIL'}  #${String(r.number).padStart(2)} ${r.name}\n        ${r.detail}`);
const passed = results.filter((r) => r.passed).length, failed = results.filter((r) => r.passed === false).length, skipped = results.filter((r) => r.passed === null).length;
const score = (m: string) => { const xs = results.filter((r) => r.metric === m && r.passed !== null); return xs.length ? `${Math.round((xs.filter((r) => r.passed).length / xs.length) * 100)}%` : 'n/a'; };
console.log(`\n${passed} of ${results.length} pass · ${failed} fail · ${skipped} skipped`);
console.log(`grounding ${score('grounding')} · anti-slop ${score('anti_slop')} · ICP accuracy ${score('icp')} · extraction accuracy ${score('extraction')}`);
if (db) {
  const runId = crypto.randomUUID();
  for (const r of results) {
    const { data: c } = await db.from('eval_cases').upsert({ number: r.number, name: r.name, expected: {} }, { onConflict: 'number' }).select('id').single();
    if (c && r.passed !== null) await db.from('eval_runs').insert({ run_id: runId, eval_case_id: c.id, passed: r.passed, detail: { detail: r.detail, metric: r.metric } });
  }
  await db.from('events').insert({ actor: 'cli', kind: 'evals.run', data: { run_id: runId, passed, failed, skipped } });
}
process.exit(failed ? 1 : 0);
