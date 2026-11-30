/** LOCAL ONLY. Browser smoke test for Phase 0: dev sign-in, role Home, kill switch on/off writes events. */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

process.loadEnvFile?.('.env.local');
const base = process.env.SMOKE_URL ?? 'http://localhost:3000';
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${msg}`); if (!ok) process.exitCode = 1; };

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const page = await browser.newPage();
async function login(email: string) {
  await page.context().clearCookies();
  await page.goto(`${base}/login`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'devpassword');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/home\//);
}

await login('dev.campaigns@indexnine.com');
check(page.url().endsWith('/home/campaign'), 'campaigns user lands on Campaign Home');
await login('dev.manager@indexnine.com');
check(page.url().endsWith('/home/manager'), 'manager user lands on Manager Home');

const before = (await admin.from('events').select('id', { count: 'exact', head: true }).like('kind', 'kill_switch.%')).count ?? 0;
await page.getByRole('button', { name: 'Kill switch' }).click();
await page.getByRole('button', { name: 'Turn on kill switch' }).click();
await page.getByText('Kill switch is on.', { exact: true }).waitFor();
check(true, 'kill switch banner shown after turning on');
check(Boolean((await admin.from('system_state').select('kill_switch').single()).data?.kill_switch), 'system_state.kill_switch = true');
await page.getByRole('button', { name: 'Kill switch ON' }).click();
await page.getByRole('button', { name: 'Turn off' }).click();
await page.getByText('Kill switch is on.', { exact: true }).waitFor({ state: 'detached' });
check(!(await admin.from('system_state').select('kill_switch').single()).data?.kill_switch, 'kill switch off again');
const after = (await admin.from('events').select('id', { count: 'exact', head: true }).like('kind', 'kill_switch.%')).count ?? 0;
check(after - before === 2, `two kill_switch events written (got ${after - before})`);

await login('dev.seller@indexnine.com');
check(page.url().endsWith('/home/seller'), 'seller lands on Seller Home');
check((await page.getByText('Spend this month').count()) === 0, 'seller sees no cost widget');
await browser.close();
