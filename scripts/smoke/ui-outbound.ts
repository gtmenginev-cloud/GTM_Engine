/**
 * LOCAL ONLY. Browser check of the Outbound workspace: every route in light and dark, no console errors, main interactions.
 * Everything it changes is mock state in its own browser, except the kill switch, which it turns on and off again.
 * Run: npx tsx scripts/smoke/ui-outbound.ts   (dev server or `npm start` with the local Supabase; SHOTS=<folder> saves screenshots)
 */
import { createClient } from '@supabase/supabase-js';
import { chromium, type Page } from 'playwright';

process.loadEnvFile?.('.env.local');
const base = process.env.SMOKE_URL ?? 'http://localhost:3000';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not local.');
const db = createClient(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${msg}`); if (!ok) process.exitCode = 1; };
const shots = process.env.SHOTS;

const { data: camp } = await db.from('campaigns').select('id').limit(1).single();
const { data: before } = await db.from('system_state').select('kill_switch').single();
if (before!.kill_switch) throw new Error('The kill switch is on. Turn it off first: the approval checks need it off.');
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
const page = await ctx.newPage();
const errors: string[] = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()}: ${m.text().slice(0, 300)}`); });
page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message.slice(0, 300)}`));
// Nothing here may leave the machine, except the web fonts that app/layout.tsx already loads on every page.
const outside: string[] = [];
page.on('request', (r) => { if (!/^(data:|blob:)/.test(r.url()) && !/^(localhost|127\.0\.0\.1|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(new URL(r.url()).hostname)) outside.push(r.url()); });

await page.goto(`${base}/login`, { timeout: 90_000 }); // a cold dev server compiles first
await page.fill('input[name=email]', 'dev.campaigns@indexnine.com');
await page.fill('input[name=password]', 'devpassword');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.waitForURL(/\/home/, { timeout: 60_000 });

const go = async (path: string) => { const r = await page.goto(base + path, { waitUntil: 'networkidle', timeout: 90_000 }); return r?.status() ?? 0; };
/** Every control has a name; no page scrolls sideways. */
const audit = (p: Page) => p.evaluate(() => {
  const bad: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('.ob button, .ob a, .ob input, .ob select, .ob textarea')) {
    if (!el.offsetParent) continue;
    const labels = (el as HTMLInputElement).labels;
    const name = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.textContent?.trim() || (labels?.length ? labels[0].textContent?.trim() : '');
    if (!name) bad.push(el.outerHTML.slice(0, 120));
  }
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  return { unnamed: bad, dup, h1: document.querySelectorAll('h1').length, main: document.querySelectorAll('main').length, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

await go('/outbound/lists');
const listHref = (await page.getByRole('link', { name: 'Logistics IT' }).getAttribute('href'))!;
await go('/outbound/sequences');
const seqHref = (await page.getByRole('link', { name: 'OutSystems Exit: FinTech and SaaS' }).getAttribute('href'))!;
const ROUTES = ['', '/people', '/companies', '/lists', listHref.replace('/outbound', ''), '/sequences', seqHref.replace('/outbound', ''), '/approvals', '/replies', '/tasks', '/analytics', '/campaigns', `/${camp!.id}`, '/prospects', '/deliverability'];

for (const theme of ['light', 'dark']) {
  await ctx.addCookies([{ name: 'gtm-theme', value: theme, url: base }]);
  for (const r of ROUTES) {
    const before = errors.length;
    const status = await go(`/outbound${r}`);
    const a = await audit(page);
    const t = await page.locator('html').getAttribute('data-theme');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const ok = status === 200 && errors.length === before && t === theme && a.h1 === 1 && a.main === 1 && !a.unnamed.length && !a.dup.length && a.wide <= 0 && (theme === 'dark') === (bg === 'rgb(16, 19, 31)');
    check(ok, `${theme} /outbound${r}${ok ? '' : ` ${JSON.stringify({ status, t, bg, ...a, errors: errors.slice(before) })}`}`);
    if (shots) await page.screenshot({ path: `${shots}/${theme}${r.replaceAll('/', '-') || '-home'}.png`, fullPage: true });
  }
}
await page.setViewportSize({ width: 390, height: 800 });
for (const r of ['', '/people', '/approvals', '/analytics', seqHref.replace('/outbound', '')]) {
  await go(`/outbound${r}`);
  const a = await audit(page);
  check(a.wide <= 0, `phone width /outbound${r} does not scroll sideways (${a.wide}px)`);
  if (shots) await page.screenshot({ path: `${shots}/phone${r.replaceAll('/', '-') || '-home'}.png`, fullPage: true });
}
await page.setViewportSize({ width: 1440, height: 900 });

// Theme toggle (app-wide, in the top bar beside Ask; D57): not in the Outbound header any more
await go('/outbound');
check(await page.locator('.ob').getByRole('button', { name: /Dark theme/ }).count() === 0, 'no theme toggle in the Outbound header');
await page.locator('header.topbar').getByRole('button', { name: 'Dark theme', pressed: true }).click();
check((await page.locator('html').getAttribute('data-theme')) === 'light', 'theme toggle switches to light');
await page.reload({ waitUntil: 'networkidle' });
check((await page.locator('html').getAttribute('data-theme')) === 'light', 'theme survives a reload');

// People: mask, reveal, filters, columns, saved search, bulk
await go('/outbound/people');
const html = await page.content();
check(!/@[a-z]+\.example|555-01/.test(html), 'People: no email or phone in the page before Reveal');
await page.getByRole('button', { name: 'Reveal email of Maribel St***t: 1 credit (mock)' }).click();
await page.getByText('maribel.stonecroft@quillstack.example').waitFor();
await page.getByRole('button', { name: /Reveal phone of Dalia .*: 8 credits \(mock\)/ }).click();
await page.getByText('Reveal credits: 9 (mock)').waitFor();
check(true, 'People: email costs 1, phone costs 8, total shown as 9');
check(await page.getByRole('button', { name: /Reveal email of Teodor/ }).isDisabled(), 'People: Reveal is off for a blocked company');
await page.getByText('Seniority', { exact: true }).first().click();
await page.getByRole('checkbox', { name: 'VP', exact: true }).check();
await page.waitForURL(/seniority=vp/);
await page.getByText('9 people').first().waitFor().catch(() => {});
const vp = await page.locator('tbody tr').count();
check(vp > 3 && vp < 15, `People: seniority filter narrows to ${vp}`);
await page.getByRole('button', { name: 'Saved searches' }).click();
await page.getByLabel('Name of this search').fill('VPs');
await page.getByRole('button', { name: 'Save current' }).click();
await page.getByRole('button', { name: 'Clear all' }).click();
await page.waitForURL((u) => !u.search);
await page.getByRole('button', { name: 'Saved searches (1)' }).click();
await page.getByRole('button', { name: 'VPs', exact: true }).click();
await page.waitForURL(/seniority=vp/);
check(true, 'People: saved search restores the filter');
await page.getByRole('button', { name: 'Clear all' }).click();
await page.waitForURL((u) => !u.search);
await page.getByRole('button', { name: 'Columns' }).click();
await page.getByRole('checkbox', { name: 'Revenue' }).check();
await page.keyboard.press('Escape');
check(await page.getByRole('columnheader', { name: 'Revenue' }).isVisible(), 'People: column picker adds a column');
await page.getByRole('button', { name: 'Name', exact: true }).click();
check((await page.getByRole('columnheader', { name: 'Name' }).getAttribute('aria-sort')) === 'ascending', 'People: sorting sets aria-sort');
await page.getByRole('button', { name: 'Next', exact: true }).click();
check(await page.getByText('26 to 40 of 40').isVisible(), 'People: second page');
await page.getByRole('button', { name: 'Previous' }).click();
await page.getByRole('button', { name: 'Company', exact: true }).click();
for (const n of ['Anselm Du***d', 'Cormac El***h']) {
  const box = page.getByRole('checkbox', { name: `Select ${n}` });
  if (!(await box.isVisible())) await page.getByRole('button', { name: 'Next', exact: true }).click();
  await box.check();
}
await page.getByRole('button', { name: 'Add to sequence' }).click();
await page.getByRole('button', { name: 'Legacy Exit: PropTech pilot' }).click();
await page.getByText('1 person added to "Legacy Exit: PropTech pilot", 1 blocked (Current client)').waitFor();
check(true, 'People: bulk add to sequence leaves the blocked person out and says so');
await page.getByRole('checkbox', { name: 'Select all 25 on this page' }).check();
await page.getByRole('button', { name: 'Add to list' }).click();
await page.getByLabel('Name of a new list').fill('Smoke list');
await page.getByRole('button', { name: 'Create and add' }).click();
await page.getByText(/25 people added to "Smoke list"/).waitFor();
await go('/outbound/lists');
await page.getByRole('link', { name: 'Smoke list' }).click();
await page.getByText('25 people').first().waitFor();
check(true, 'Lists: a new list opens and shows its 25 people');

// Companies: drawer, keyboard, research, block
await go('/outbound/companies');
await page.getByRole('button', { name: 'Cindervale Credit' }).click();
const dialog = page.getByRole('dialog');
await dialog.getByRole('tab', { name: 'Overview' }).focus();
await page.keyboard.press('ArrowRight');
await page.keyboard.press('ArrowRight');
check((await dialog.getByRole('tab', { name: 'Research' }).getAttribute('aria-selected')) === 'true', 'Company drawer: arrow keys move between tabs');
await dialog.getByRole('button', { name: 'Run research' }).click();
await dialog.getByRole('heading', { name: /Likely clients \(1\)/ }).waitFor();
check((await dialog.getByText(/Rules gate:/).count()) > 0 || (await dialog.getByText('Pass', { exact: true }).count()) > 0, 'Company drawer: research returns facts with gate results');
if (shots) await page.screenshot({ path: `${shots}/drawer-research.png` });
await page.keyboard.press('Escape');
check(!(await dialog.isVisible()), 'Company drawer: Escape closes it');
check((await page.evaluate(() => document.activeElement?.textContent)) === 'Cindervale Credit', 'Company drawer: focus returns to the row');
await page.getByRole('button', { name: 'Gableworth' }).click();
await dialog.getByText('Blocked: Current client.').waitFor();
await dialog.getByRole('tab', { name: 'Research' }).click();
check(await dialog.getByRole('button', { name: /Run research/ }).isDisabled(), 'Company drawer: blocked company shows the reason and cannot be researched');
await page.keyboard.press('Escape');

// Sequence editor
await go(seqHref);
await page.getByRole('button', { name: 'Edit steps' }).click();
await page.getByRole('group', { name: 'Add a step' }).getByRole('button', { name: 'Wait' }).click();
await page.getByRole('button', { name: 'Save steps' }).click();
check(await page.getByText('A sequence cannot end with a wait.').isVisible(), 'Sequence editor: refuses a trailing wait');
await page.getByRole('group', { name: 'Add a step' }).getByRole('button', { name: 'Call' }).click();
await page.getByRole('button', { name: 'Save steps' }).click();
await page.getByText('Steps saved in this browser (mock)').waitFor();
await page.reload({ waitUntil: 'networkidle' });
check((await page.locator('.ob-step').count()) === 11, `Sequence editor: saved steps survive a reload (${await page.locator('.ob-step').count()})`);

// Approvals
const touches = async () => (await db.from('touches').select('id', { count: 'exact', head: true })).count;
const t0 = await touches();
await go('/outbound/approvals?draft=draft-1');
await page.getByRole('button', { name: 'Approve', exact: true }).click();
await page.getByText('Approved. Nothing was sent: sending is disabled (SEND_ENABLED=false).').waitFor();
check(true, 'Approvals: approve shows that sending is disabled');
await go('/outbound/approvals?draft=draft-4');
check(await page.getByRole('button', { name: 'Approve', exact: true }).isDisabled(), 'Approvals: a failed check blocks Approve');
await page.getByRole('button', { name: 'Edit then approve' }).click();
const body = page.getByRole('textbox', { name: 'Body' });
await body.fill((await body.inputValue()).replace('Teams like yours cut regression time by 63% with suites that update themselves.', 'Suites that update themselves take that load off the team.'));
await page.getByRole('button', { name: 'Approve edited draft' }).click();
await page.getByText('Approved with your edits. Nothing was sent').waitFor();
check(true, 'Approvals: edit removes the unverified number, rules pass, approved');
await go('/outbound/approvals?draft=draft-9');
check(await page.getByRole('region', { name: 'Original email' }).isVisible() && await page.getByRole('region', { name: 'Draft reply' }).isVisible(), 'Approvals: reply shows the original beside the draft');
if (shots) await page.screenshot({ path: `${shots}/approval-reply.png`, fullPage: true });
await page.getByRole('button', { name: 'Reject' }).click();
await page.getByRole('button', { name: 'Reject draft' }).click();
check(await page.getByLabel(/Why is this draft rejected/).isVisible(), 'Approvals: reject without a reason is refused');
await page.getByLabel(/Why is this draft rejected/).fill('Wrong tone');
await page.getByRole('button', { name: 'Reject draft' }).click();
await page.getByRole('button', { name: 'Decided (3)' }).click();
check(await page.getByText('Reason: Wrong tone').isVisible(), 'Approvals: decided list keeps the reason');
check((await touches()) === t0, 'Approvals: no touch was written to the database');

// Kill switch: same switch as the top bar, refuses Approve
try {
  await go('/outbound/approvals?draft=draft-2');
  await page.getByRole('switch', { name: /Kill switch/ }).click();
  await page.getByRole('button', { name: 'Turn on kill switch' }).click();
  await page.getByRole('alert').filter({ hasText: 'Kill switch is on' }).waitFor();
  await page.reload({ waitUntil: 'networkidle' });
  const { data: st } = await db.from('system_state').select('kill_switch').single();
  check(st!.kill_switch === true && await page.getByRole('button', { name: 'Approve', exact: true }).isDisabled(), 'Kill switch in the Outbound header is the real one and blocks Approve');
} finally {
  await db.from('system_state').update({ kill_switch: before!.kill_switch }).eq('singleton', true);
}

// Replies and tasks
await go('/outbound/replies');
await page.getByRole('button', { name: /^Escalate \(1\)/ }).click();
check(await page.getByText('No draft on purpose').isVisible(), 'Replies: label filter and escalate note');
await page.getByRole('button', { name: /^All \(/ }).click();
check(await page.getByRole('link', { name: 'Review this draft' }).isVisible(), 'Replies: linked draft');
await go('/outbound/tasks');
await page.getByRole('button', { name: 'Complete: Call Noor Halvorsgate' }).click();
await page.getByRole('status').getByRole('button', { name: 'Undo' }).click();
check(await page.getByRole('button', { name: 'Complete: Call Noor Halvorsgate' }).isVisible(), 'Tasks: complete and undo');
await page.getByRole('button', { name: 'Skip: Call Noor Halvorsgate' }).click();
check(await page.getByRole('button', { name: 'Undo: Call Noor Halvorsgate' }).isVisible(), 'Tasks: skip');

// Analytics reflects the decisions made above
await go('/outbound/analytics');
check(await page.getByText('6 waiting').isVisible(), 'Analytics: three decisions left 6 of 9 waiting');
await page.getByRole('button', { name: 'Show as table' }).click();
check(await page.getByRole('heading', { name: 'By week' }).isVisible(), 'Analytics: table view');

await page.getByRole('button', { name: 'Reset mock data' }).click();
await page.getByRole('button', { name: 'Reset', exact: true }).click();
await page.getByText('9 waiting').waitFor();
check(true, 'Reset mock data clears everything');

check(!errors.length, `no console errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
check(!outside.length, `no request left this machine except web fonts${outside.length ? `: ${[...new Set(outside)].join(' ')}` : ''}`);
await browser.close();
