/**
 * Grant a role to a user who has signed in at least once.
 * Usage: npm run grant-role -- someone@indexnine.com campaigns
 * Uses the service-role key from .env.local / .env (server-side only).
 */
import { createClient } from '@supabase/supabase-js';
import { ROLES, type Role } from '../lib/auth/roles';

process.loadEnvFile?.('.env.local');
const [email, role] = process.argv.slice(2);
if (!email || !role || !(ROLES as readonly string[]).includes(role)) {
  console.error(`Usage: npm run grant-role -- <email> <${ROLES.join('|')}>`);
  process.exit(1);
}
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY'); process.exit(1); }
const db = createClient(url, key, { auth: { persistSession: false } });
const { data: profile, error } = await db.from('profiles').select('user_id').ilike('email', email).maybeSingle();
if (error || !profile) { console.error(`No profile for ${email}. They must sign in once first.`); process.exit(1); }
const { error: e2 } = await db.from('user_roles').upsert({ user_id: profile.user_id, role: role as Role }, { onConflict: 'user_id,role' });
if (e2) { console.error(e2.message); process.exit(1); }
await db.from('events').insert({ actor: 'cli', kind: 'role.granted', ref_table: 'user_roles', ref_id: profile.user_id, data: { email, role } });
console.log(`Granted ${role} to ${email}`);
