/**
 * Smoke test for the static roadmap screens (components/static): tabs switch content, roadmap buttons show a notice,
 * in-app links navigate. Run with the dev server up and NEXT_PUBLIC_DEV_LOGIN=true: npx tsx scripts/smoke/ui-static.ts
 */
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
let failed = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${base}/login`);
await page.fill('input[name=email]', 'dev.manager@indexnine.com');
await page.fill('input[name=password]', 'devpassword');
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForURL(/\/home\//);

const dc = page.locator('.dc main');
const tab = (name: string | RegExp) => dc.getByRole('tab', { name });

await page.goto(`${base}/inbound`);
await tab('Overview').click();
check(await dc.getByText('31 target companies').isVisible(), 'Inbound: Overview tab shows the overview cards');
await tab('AI visibility').click();
check(await dc.getByText('Prompts tracked').isVisible(), 'Inbound: AI visibility tab shows prompts');
check((await tab('AI visibility').getAttribute('aria-selected')) !== null, 'Inbound: AI visibility tab is marked selected');
await tab('Pages and SEO').click();
check(await dc.getByText('Ranks #4').isVisible(), 'Inbound: Pages and SEO tab');
await tab('Concierge').click();
check(await dc.getByText('Concierge chat').isVisible(), 'Inbound: Concierge tab');
await tab(/Leads inbox/).click();
await dc.getByRole('link', { name: 'Triage' }).first().click();
await page.waitForURL(/\/crm\/accounts/);
check(true, 'Inbound: Triage opens CRM accounts');

await page.goto(`${base}/content`);
await tab('Library').click();
check((await tab('Library').getAttribute('aria-selected')) !== null, 'Content Studio: Library tab');
await tab('Board').click();
await dc.getByRole('button', { name: 'New brief' }).click();
check(await page.getByRole('status').filter({ hasText: 'roadmap' }).isVisible(), 'Content Studio: New brief shows a roadmap notice');

await page.goto(`${base}/referrals`);
await tab('Partners').click();
check((await tab('Partners').getAttribute('aria-selected')) !== null, 'Referrals: Partners tab');
await tab(/Champions/).click();
check((await tab(/Champions/).getAttribute('aria-selected')) !== null, 'Referrals: Champions tab');

await browser.close();
process.exit(failed ? 1 : 0);
