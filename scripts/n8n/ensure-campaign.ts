/**
 * Creates or completes the "Vendor displacement" campaign that the n8n bridge writes into (PHASE_N8N_BRIDGE.md
 * section 5): offer A1, owner from N8N_CAMPAIGN_OWNER_EMAIL (that person approves the drafts), sender mailbox
 * TEST_SENDER_MAILBOX, and the five-step sequence (email d0, LinkedIn d2, email d4, LinkedIn d7, email d10).
 *
 * Usage: npm run n8n:campaign             prints the plan, writes nothing
 *        npm run n8n:campaign -- --apply  writes it
 * N8N_ENV_FILE picks the env file (default .env.local). Prints actions only, never secrets or addresses.
 */
import { createClient } from '@supabase/supabase-js';
import { ensureCampaign } from '../../lib/integrations/n8n/setup';

process.loadEnvFile?.(process.env.N8N_ENV_FILE ?? '.env.local');
const apply = process.argv.includes('--apply');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

const plan = await ensureCampaign(db, process.env, { apply });
for (const a of plan.actions) console.log(`${apply && !plan.problems.length ? 'done' : 'plan'}: ${a}`);
for (const p of plan.problems) console.log(`problem: ${p}`);
if (plan.problems.length) console.log('\nNothing was written. Fix the problems above and run again.');
else if (!apply) console.log('\nDry run. Run again with --apply to write this.');
else console.log(`\nCampaign ready${plan.campaignId ? ` (id ${plan.campaignId})` : ''}.`);
process.exit(plan.problems.length ? 1 : 0);
