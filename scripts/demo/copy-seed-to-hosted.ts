/**
 * Copies the MOCK synthetic seed from the local database to the hosted Supabase project through the REST API
 * (service-role key; no database password needed). Run only right after `supabase db reset` (seed only, no dev users,
 * no demo data): it refuses if the local database has any auth users, so local dev users with known passwords are
 * never copied. Rows are upserted by id, so running it twice is safe.
 *   LOCAL_ENV=.env.local HOSTED_ENV=.env npx tsx scripts/demo/copy-seed-to-hosted.ts
 */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const parse = (f: string) => Object.fromEntries(readFileSync(f, 'utf8').split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim()]; }));
const L = parse(process.env.LOCAL_ENV ?? '.env.local');
const R = parse(process.env.HOSTED_ENV ?? '.env');
if (!/127\.0\.0\.1|localhost/.test(L.NEXT_PUBLIC_SUPABASE_URL)) throw new Error('LOCAL_ENV must point at the local Supabase');
if (!/supabase\.co/.test(R.NEXT_PUBLIC_SUPABASE_URL)) throw new Error('HOSTED_ENV must point at the hosted project');
const local = createClient(L.NEXT_PUBLIC_SUPABASE_URL, L.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const hosted = createClient(R.NEXT_PUBLIC_SUPABASE_URL, R.SUPABASE_SECRET_KEY ?? R.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const { data: users } = await local.auth.admin.listUsers({ page: 1, perPage: 1 });
if (users?.users.length) throw new Error('Local database has auth users (dev users). Run `npx supabase db reset` first so only the seed is copied.');
const { count: hostedAccounts } = await hosted.from('accounts').select('id', { count: 'exact', head: true });
console.log(`hosted accounts before: ${hostedAccounts}`);

const TABLES = ['offers', 'proof_items', 'voice_profiles', 'icp_segments', 'personas', 'competitors', 'partners', 'mailboxes', 'campaigns', 'research_recipes', 'sequences', 'sequence_steps', 'accounts', 'account_locks', 'billing_records', 'people', 'signals', 'deals', 'activities', 'suppressions', 'referrals', 'budgets', 'autonomy_settings', 'events'];
async function all(table: string) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await local.from(table).select('*').range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data ?? []));
    if (!data || data.length < 1000) return rows;
  }
}
for (const t of TABLES) {
  let rows = await all(t);
  // Parents before children for self-references.
  if (t === 'campaigns') rows = rows.sort((a, b) => Number(Boolean(a.parent_campaign_id)) - Number(Boolean(b.parent_campaign_id)));
  if (t === 'accounts') rows = rows.sort((a, b) => Number(Boolean(a.parent_account_id)) - Number(Boolean(b.parent_account_id)));
  // budgets has a natural unique key; seed rows may collide with none on a fresh project.
  for (let i = 0; i < rows.length; i += 400) {
    const { error } = await hosted.from(t).upsert(rows.slice(i, i + 400), { onConflict: 'id' });
    if (error) throw new Error(`${t}: ${error.message}`);
  }
  console.log(`${t}: ${rows.length}`);
}
await hosted.from('events').insert({ actor: 'cli', kind: 'seed.copied', data: { tables: TABLES.length } });
console.log('done');
