/**
 * LOCAL DEVELOPMENT ONLY. Signs a dev user in with @supabase/ssr and prints the exact Cookie header the
 * library would set, so smoke tests can call pages with curl. Usage: tsx scripts/smoke/session-cookie.ts dev.seller@indexnine.com
 */
import { createServerClient } from '@supabase/ssr';

process.loadEnvFile?.('.env.local');
const email = process.argv[2] ?? 'dev.campaigns@indexnine.com';
const jar = new Map<string, string>();
const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  cookies: {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    setAll: (cs) => cs.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
  },
});
const { error } = await sb.auth.signInWithPassword({ email, password: 'devpassword' });
if (error) { console.error(error.message); process.exit(1); }
process.stdout.write([...jar].map(([n, v]) => `${n}=${v}`).join('; '));
