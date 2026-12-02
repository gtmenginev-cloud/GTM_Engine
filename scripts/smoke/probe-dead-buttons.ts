/**
 * Diagnostic: on each app page, click every visible button in the main area and report the ones that change
 * nothing (no DOM change, no navigation, no dialog). Run with the dev server up: npx tsx scripts/smoke/probe-dead-buttons.ts
 */
import { chromium } from 'playwright';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const PAGES = ['/home/manager', '/home/campaign', '/home/content', '/home/seller', '/home/leadership', '/inbox', '/outbound/campaigns', '/inbound',
  '/content', '/referrals', '/crm/accounts', '/crm/deals', '/brain', '/admin/integrations'];
const SKIP = /kill switch|sign out|approve|send|delete|turn on|reject|run research|save|create|import/i; // writes or sends

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('dialog', (d) => d.dismiss());
await page.goto(`${base}/login`);
await page.fill('input[name=email]', 'dev.manager@indexnine.com');
await page.fill('input[name=password]', 'devpassword');
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForURL(/\/home\//);

for (const path of PAGES) {
  await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
  const main = page.locator('main').first();
  const n = await main.locator('button:visible').count();
  const dead: string[] = [];
  for (let i = 0; i < n; i++) {
    await page.goto(`${base}${path}`, { waitUntil: 'networkidle' });
    const b = page.locator('main').first().locator('button:visible').nth(i);
    if (!(await b.count())) continue;
    const label = ((await b.innerText().catch(() => '')) || (await b.getAttribute('aria-label')) || '?').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (SKIP.test(label) || (await b.isDisabled())) continue;
    const before = await page.evaluate(() => document.body.innerHTML.length + '|' + location.href);
    await b.click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => document.body.innerHTML.length + '|' + location.href);
    if (before === after) dead.push(label);
  }
  console.log(`${path}: ${n} buttons${dead.length ? `, no visible effect: ${dead.join(' / ')}` : ''}`);
}
await browser.close();
