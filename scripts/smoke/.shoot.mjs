import { chromium } from 'playwright';
const [base, outDir, ...pages] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
for (const pg of pages) {
  await p.goto(`${base}/${pg}`, { waitUntil: 'networkidle' }).catch(() => {});
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${outDir}/${pg.replace(/[\/?=&]/g, '_')}.png`, fullPage: true });
}
console.log('errors:', errs.slice(0, 5));
await b.close();
