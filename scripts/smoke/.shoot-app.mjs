import { chromium } from 'playwright';
const [user, outDir, ...pages] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://localhost:3000/login');
await p.locator('summary').click();
await p.selectOption('select[name=email]', `${user}@indexnine.com`);
await p.getByRole('button', { name: 'Sign in', exact: true }).click();
await p.waitForURL(/\/home\//);
for (const pg of pages) {
  await p.goto(`http://localhost:3000${pg}`, { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${outDir}/app${pg.replace(/[\/?=&]/g, '_')}.png`, fullPage: true });
}
await b.close();
