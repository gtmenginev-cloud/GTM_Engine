/**
 * Shared demo accounts for email + password sign-in (DECISIONS D21, PASSWORD_LOGIN=true).
 * Temporary open access so anyone given the password can see the site; replace with per-person accounts later.
 * Same emails, names and roles as scripts/dev-users.sql, so the demo loader's owner lookups match.
 * The password is never committed: pass it in DEMO_PASSWORD.
 *
 * Usage: DEMO_ENV_FILE=.env DEMO_PASSWORD='…' npm run demo:users
 * Idempotent: existing accounts get the new password and their roles re-applied.
 */
import { createClient } from '@supabase/supabase-js';
import type { Role } from '../../lib/auth/roles';

process.loadEnvFile?.(process.env.DEMO_ENV_FILE ?? '.env.local');
const password = process.env.DEMO_PASSWORD;
if (!password || password.length < 10) throw new Error('Set DEMO_PASSWORD (at least 10 characters).');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

const USERS: { email: string; name: string; roles: Role[] }[] = [
  { email: 'dev.manager@indexnine.com', name: 'Maya Iyer', roles: ['manager', 'admin'] },
  { email: 'dev.campaigns@indexnine.com', name: 'Arjun Mehta', roles: ['campaigns', 'admin'] },
  { email: 'dev.content@indexnine.com', name: 'Sara Pinto', roles: ['content'] },
  { email: 'dev.seller@indexnine.com', name: 'Ravi Kumar', roles: ['seller'] },
  { email: 'dev.seller2@indexnine.com', name: 'Kabir Shah', roles: ['seller'] },
  { email: 'dev.leadership@indexnine.com', name: 'Lena Ortiz', roles: ['leadership'] },
];

const { data: list, error: listErr } = await db.auth.admin.listUsers({ perPage: 1000 });
if (listErr) throw listErr;
const ids: Record<string, string> = {};

for (const u of USERS) {
  const existing = list.users.find((x) => x.email?.toLowerCase() === u.email);
  let id = existing?.id;
  if (id) {
    const { error } = await db.auth.admin.updateUserById(id, { password, email_confirm: true, user_metadata: { full_name: u.name } });
    if (error) throw new Error(`${u.email}: ${error.message}`);
  } else {
    const { data, error } = await db.auth.admin.createUser({ email: u.email, password, email_confirm: true, user_metadata: { full_name: u.name } });
    if (error || !data.user) throw new Error(`${u.email}: ${error?.message ?? 'not created'}`);
    id = data.user.id;
  }
  ids[u.email] = id;
  const { error: rErr } = await db.from('user_roles').upsert(u.roles.map((role) => ({ user_id: id, role })), { onConflict: 'user_id,role' });
  if (rErr) throw new Error(`${u.email} roles: ${rErr.message}`);
  await db.from('profiles').update({ is_synthetic: true, full_name: u.name }).eq('user_id', id);
  console.log(`${existing ? 'updated' : 'created'} ${u.email} (${u.roles.join(', ')})`);
}

// Owners for demo records that have none, as scripts/dev-users.sql does locally.
const own = async (table: string, owner: string, filter?: (q: any) => any) => {
  let q = db.from(table).update({ owner_user_id: owner }).is('owner_user_id', null);
  if (filter) q = filter(q);
  const { error } = await q;
  if (error) console.warn(`${table} owners: ${error.message}`);
};
await own('campaigns', ids['dev.campaigns@indexnine.com']);
await own('offers', ids['dev.manager@indexnine.com']);
await own('accounts', ids['dev.seller@indexnine.com'], (q) => q.eq('lifecycle', 'Current client'));
const { data: deals } = await db.from('deals').select('id').is('owner_user_id', null).order('name');
for (const [i, d] of (deals ?? []).entries()) {
  await db.from('deals').update({ owner_user_id: ids[i % 2 === 0 ? 'dev.seller@indexnine.com' : 'dev.seller2@indexnine.com'] }).eq('id', d.id);
}
console.log('Done. Sign in on /login with any of the emails above and DEMO_PASSWORD.');
