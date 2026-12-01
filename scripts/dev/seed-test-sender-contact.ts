/**
 * LOCAL ONLY. Creates a synthetic CRM contact for the test sender mailbox, so Ask can draft a reply to the labelled test
 * email (D51: a listed email's sender is a valid recipient only when it is a CRM person). The address is read from
 * TEST_SENDER_MAILBOX at run time and never printed or committed. Idempotent.
 *
 * Usage: npx tsx scripts/dev/seed-test-sender-contact.ts   (reads .env.local; refuses a non-local Supabase URL)
 */
import { createClient } from '@supabase/supabase-js';

process.loadEnvFile('.env.local');
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const email = (process.env.TEST_SENDER_MAILBOX ?? '').trim().toLowerCase();
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) throw new Error('Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not a local Supabase.');
if (!key) throw new Error('Set SUPABASE_SECRET_KEY in .env.local (local Supabase).');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Set TEST_SENDER_MAILBOX in .env.local.');

const db = createClient(url, key, { auth: { persistSession: false } });
const DOMAIN = 'northwind-lending.example'; // synthetic, matches the synthetic test email

const { data: acc0 } = await db.from('accounts').select('id').eq('domain', DOMAIN).maybeSingle();
let accountId = acc0?.id as string | undefined;
if (!accountId) {
  const { data, error } = await db.from('accounts').insert({ name: 'Northwind Lending', domain: DOMAIN, industry: 'Financial services', region: 'North America', lifecycle: 'Target', source: 'manual', is_synthetic: true }).select('id').single();
  if (error) throw new Error(`account insert failed: ${error.message}`);
  accountId = data.id;
}
const { data: p0 } = await db.from('people').select('id').ilike('email', email).maybeSingle();
if (p0) console.log('Test sender contact already exists (Priya Nair, Northwind Lending).');
else {
  const { error } = await db.from('people').insert({ account_id: accountId, full_name: 'Priya Nair', title: 'IT Director', seniority: 'director', email, email_status: 'verified', status: 'active', is_synthetic: true });
  if (error) throw new Error(`person insert failed: ${error.message}`);
  console.log('Created synthetic contact Priya Nair at Northwind Lending for the test sender (address from TEST_SENDER_MAILBOX).');
}
