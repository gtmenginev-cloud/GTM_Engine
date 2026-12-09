/**
 * Adds the anonymized proof items that the n8n drafts cite (PV-VD-01 cost result, PV-VD-02 handover time,
 * PV-VD-03 delivery audit; lib/integrations/n8n/setup.ts). MOCK: the wording waits for the owner's confirmation, so
 * the items are added as draft; a draft that cites a draft item fails the stale_proof guard and cannot be sent.
 *
 * Usage: npm run n8n:proof                            prints the plan, writes nothing
 *        npm run n8n:proof -- --apply                 adds them as draft
 *        npm run n8n:proof -- --apply --activate      adds or activates them (only after the owner confirms the wording)
 * N8N_ENV_FILE picks the env file (default .env.local). Prints actions only, never secrets.
 */
import { createClient } from '@supabase/supabase-js';
import { ensureProofItems } from '../../lib/integrations/n8n/setup';

process.loadEnvFile?.(process.env.N8N_ENV_FILE ?? '.env.local');
const apply = process.argv.includes('--apply');
const activate = process.argv.includes('--activate');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

const plan = await ensureProofItems(db, { apply, activate });
for (const a of plan.actions) console.log(`${apply && !plan.problems.length ? 'done' : 'plan'}: ${a}`);
for (const p of plan.problems) console.log(`problem: ${p}`);
if (plan.problems.length) console.log('\nNothing was written. Fix the problems above and run again.');
else if (!apply) console.log('\nDry run. Run again with --apply to write this.');
process.exit(plan.problems.length ? 1 : 0);
