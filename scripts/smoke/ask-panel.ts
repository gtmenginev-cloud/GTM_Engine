/**
 * Smoke test for the merged Ask panel (DECISIONS D45, D47). Run with the dev server up against LOCAL Supabase and
 * NEXT_PUBLIC_DEV_LOGIN=true: npx tsx scripts/smoke/ask-panel.ts. Calls the real Gemini model (synthetic data only).
 * SHOTS=<dir> saves screenshots.
 */
import { chromium, type Page } from 'playwright';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const shots = process.env.SHOTS;
let failed = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };

async function signIn(page: Page, email: string) {
  await page.goto(`${base}/login`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'devpassword');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/home\//, { timeout: 60_000 });
}
/** Sends a question and waits for that turn's answer or error. Returns the turn text. */
async function askQ(page: Page, question: string) {
  const panel = page.getByRole('complementary', { name: 'Ask' });
  const before = await panel.locator('.ask__turn').count();
  await panel.locator('#askbox').fill(question);
  await panel.getByRole('button', { name: 'Send' }).click();
  const turn = panel.locator('.ask__turn').nth(before);
  await turn.locator('.ask__a, [role=alert]').first().waitFor({ timeout: 90_000 });
  return { turn, text: await turn.innerText() };
}

const askButton = (page: Page) => page.getByRole('button', { name: /^Ask(,|$)/ });
/** Forget what this browser has shown and summarised, and read platform updates from 7 days back (seed data). */
async function freshBrowserState(page: Page) {
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith('gtm.ask.') || k === 'gtm.emailChat.summarised') localStorage.removeItem(k);
    localStorage.setItem('gtm.ask.cursor.platform', new Date(Date.now() - 7 * 864e5 + 60_000).toISOString());
  });
  await page.reload();
}
const summaryTurns = (page: Page) => page.locator('aside.ask .ask__q', { hasText: /^Summary of/ });
/** Labels of the turn's "Used" chips (not "Looked at"). */
async function usedChips(turn: ReturnType<Page['locator']>) {
  const block = turn.locator('.stack', { has: turn.page().locator('.ask__label', { hasText: /^Used$/ }) });
  return block.count().then((n) => (n ? block.locator('.ask__chip').allInnerTexts() : []));
}
/** Read-only counts from the LOCAL database (scripts/psql-local.sh), to prove what a click created and that nothing was sent. */
const { execFileSync } = await import('node:child_process');
const sql = (q: string) => execFileSync('scripts/psql-local.sh', ['-At', '-c', q], { encoding: 'utf8' }).trim();
const dbCounts = () => ({
  pending: Number(sql("select count(*) from approvals where state = 'pending'")),
  touches: Number(sql('select count(*) from touches')),
  sent: Number(sql("select count(*) from events where kind = 'send.sent'")),
  askDrafts: Number(sql("select count(*) from events where kind = 'ask.draft.created'")),
});
const devLog = process.env.DEV_LOG; // optional: the dev server log, to check tool calls in the content-free trace
const { readFileSync } = await import('node:fs');
const logLines = () => (devLog ? readFileSync(devLog, 'utf8').split('\n').length : 0);
const logSince = (n: number) => (devLog ? readFileSync(devLog, 'utf8').split('\n').slice(n).join('\n') : '');

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });

// Golden checks (checkpoint C, D48), as the campaigns admin who reported them. History is cleared so the model must read.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, 'dev.campaigns@indexnine.com');
  await askButton(page).click(); // lets the automatic summary run once, then a reload starts a clean conversation
  await page.waitForTimeout(3000);
  await page.waitForFunction(() => !document.querySelector('aside.ask')?.textContent?.includes('Reading the records…'), null, { timeout: 90_000 }).catch(() => {});
  await page.reload();
  await askButton(page).click();
  await page.waitForTimeout(2000);

  const g1 = await askQ(page, "What's the update today?");
  const g1used = await usedChips(g1.turn);
  console.log('  G1:', g1.text.replace(/\s+/g, ' ').slice(0, 300));
  check(/legacy|priya|northwind|migration/i.test(g1.text) && !/none found|no new emails/i.test(g1.text), 'golden 1: "update today" reports the listed email');
  check(g1used.some((u) => u.startsWith('✉')), 'golden 4a: the email it relied on is cited (Used)');

  const mark = logLines();
  const g2 = await askQ(page, 'Summarise the email about legacy app migration. Who sent it and what do they want?');
  console.log('  G2:', g2.text.replace(/\s+/g, ' ').slice(0, 300));
  check(!/could not be retrieved|not available|unable to (retrieve|access)/i.test(g2.text) && /tuesday|wednesday|call/i.test(g2.text), 'golden 2: the email text is read (get_email works)');
  if (devLog) check(/\[ask\] call get_email \{"email_id":"[A-Za-z0-9]+"\} → 1 item/.test(logSince(mark)), 'golden 2: server trace shows get_email returned the email');
  check((await usedChips(g2.turn)).some((u) => u.startsWith('✉')), 'golden 4b: the email is cited (Used)');

  const g3 = await askQ(page, 'What inbound leads, referrals and social posts do we have, and what does CRM data health show?');
  console.log('  G3:', g3.text.replace(/\s+/g, ' ').slice(0, 400));
  check(/static|sample|mockup/i.test(g3.text) && /3/.test(g3.text), 'golden 3: inbound and social numbers reported as static sample data');
  check(/duplicate|bounced|past client|champion/i.test(g3.text), 'golden 3: CRM data health from the database');
  check((await usedChips(g3.turn)).length > 0, 'golden 4c: the records it relied on are cited (Used)');
  const g5 = await askQ(page, 'What referrals do we have?');
  console.log('  G5:', g5.text.replace(/\s+/g, ' ').slice(0, 400));
  check(/ask sent|accepted|intro made/i.test(g5.text), 'golden 5: referrals answered from the database rows');
  check(!/5 asks|2 intros/i.test(g5.text) || /static|sample|mockup/i.test(g5.text), 'golden 5: mockup numbers only as a labelled note');
  check((await usedChips(g5.turn)).some((u) => u.startsWith('Referral ·')), 'golden 5: referral records cited (Used)');
  check(!/\[[a-z_]+\]/.test(g1.text + g2.text + g3.text + g5.text), 'golden: no [tool_name] markers in answers');

  // Golden 6 (checkpoint D, D51): a draft card; only the click creates exactly one pending approval; nothing is sent.
  // Needs the synthetic CRM contact for the test sender: npx tsx scripts/dev/seed-test-sender-contact.ts (local only).
  // Re-running within 10 minutes is refused as a duplicate while the previous Ask draft is still pending (by design).
  const before = dbCounts();
  const g6 = await askQ(page, 'Draft a reply to the legacy app migration email');
  const card = g6.turn.locator('section.ask__draft');
  const hasCard = await card.waitFor({ timeout: 30_000 }).then(() => true, () => false);
  console.log('  G6:', g6.text.replace(/\s+/g, ' ').slice(0, 400));
  check(hasCard && (await card.getByRole('button', { name: 'Send to Inbox for approval' }).isVisible()), 'golden 6: draft card with "Send to Inbox for approval"');
  check(hasCard && /Priya Nair/.test(await card.innerText()), 'golden 6: recipient is the CRM contact for the email sender');
  const mid = dbCounts();
  check(JSON.stringify(mid) === JSON.stringify(before), 'golden 6: proposing created nothing (no approval, touch or event)');
  if (hasCard) {
    const select = card.getByLabel('Campaign for this draft');
    if (!(await select.inputValue())) {
      const opts = await select.locator('option').allInnerTexts();
      const pick = opts.find((o) => /OutSystems/.test(o)) ?? opts.find((o) => o && !o.startsWith('Choose'));
      if (pick) await select.selectOption({ label: pick });
    }
    await card.getByRole('button', { name: 'Send to Inbox for approval' }).click();
    const done = await card.getByRole('status').filter({ hasText: 'Added to the Inbox' }).waitFor({ timeout: 60_000 }).then(() => true, () => false);
    console.log('  G6 result:', (await card.innerText()).replace(/\s+/g, ' ').slice(-260));
    const after = dbCounts();
    check(done && after.pending === before.pending + 1 && after.askDrafts === before.askDrafts + 1, 'golden 6: the click created exactly one pending approval and one ask.draft.created event');
    const art = sql("select ref_id from events where kind = 'ask.draft.created' order by at desc limit 1");
    const guards = art ? Number(sql(`select count(*) from guard_runs g join artifact_versions v on v.id = g.artifact_version_id where v.artifact_id = '${art.replace(/[^0-9a-f-]/g, '')}' and g.phase = 'draft'`)) : 0;
    check(guards > 0, `golden 6: the new draft has draft-time guard results (${guards})`);
    check(after.touches === before.touches && after.sent === before.sent, 'golden 6: nothing was sent (no new touch, no send event)');
    check(!(await card.getByRole('button', { name: 'Send to Inbox for approval' }).count()), 'golden 6: the card cannot create it twice');
  }
  if (shots) await page.screenshot({ path: `${shots}/ask-golden.png` });
  await page.close();
}

// Manager, checkpoint B: badge with the panel closed, one summary for both kinds on open, badge cleared.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, 'dev.manager@indexnine.com');
  await freshBrowserState(page);
  const labelled = await page.getByRole('button', { name: /^Ask, / }).waitFor({ timeout: 20_000 }).then(() => true, () => false);
  const label = labelled ? await askButton(page).getAttribute('aria-label') : null;
  console.log('  badge label:', label, '| badge text:', await page.locator('.topbar__askbadge').innerText().catch(() => '-'));
  check(!!label && /new email/.test(label) && /platform update/.test(label), 'manager: badge counts emails and platform updates with the panel closed');
  check((await page.getByRole('complementary', { name: 'Ask' }).count()) === 0, 'manager: panel still closed (poll runs without it)');
  await askButton(page).click();
  const panel = page.getByRole('complementary', { name: 'Ask' });
  await panel.getByText(/New platform updates/).first().waitFor({ timeout: 15_000 }).catch(() => {});
  check((await panel.getByRole('region', { name: 'Platform updates' }).count()) === 1, 'manager: panel lists platform updates');
  check((await panel.getByText(/Latest emails/).count()) === 1, 'manager: panel lists emails');
  await panel.locator('.ask__turn .ask__a, .ask__turn [role=alert]').first().waitFor({ timeout: 90_000 });
  const sTurns = await summaryTurns(page).allInnerTexts();
  console.log('  summary turns:', sTurns, '|', (await panel.locator('.ask__turn').first().innerText()).replace(/\s+/g, ' ').slice(0, 300));
  check(sTurns.length === 1 && /email/.test(sTurns[0]) && /platform update/.test(sTurns[0]), 'manager: one summary covers both kinds');
  check((await askButton(page).getAttribute('aria-label')) === 'Ask' && (await page.locator('.topbar__askbadge').count()) === 0, 'manager: badge cleared when opened');
  await page.getByRole('button', { name: 'Close Ask' }).click();
  await page.reload();
  await page.waitForTimeout(6000);
  check((await askButton(page).getAttribute('aria-label')) === 'Ask', 'manager: after reload nothing counts as new again');
  await askButton(page).click();
  await page.waitForTimeout(4000);
  check((await summaryTurns(page).count()) === 0, 'manager: no second summary for the same items');
  if (shots) await page.screenshot({ path: `${shots}/ask-badge-open.png` });
  await page.close();
}

// Manager: one Ask button, email list, records with links, follow-up question.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, 'dev.manager@indexnine.com');
  check(await askButton(page).isVisible(), 'manager: Ask button');
  check((await page.getByRole('button', { name: 'Email chat' }).count()) === 0, 'manager: no separate Email chat button');
  const t0 = Date.now();
  await askButton(page).click();
  const panel = page.getByRole('complementary', { name: 'Ask' });
  const loaded = await panel.getByText(/Latest emails|No emails yet/).first().waitFor({ timeout: 15_000 }).then(() => true, () => false);
  check(loaded && Date.now() - t0 < 10_000, `manager: email list shown in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  // Let an automatic summary (if any) finish so questions are not blocked.
  await page.waitForFunction(() => !document.querySelector('aside.ask')?.textContent?.includes('Reading the records…'), null, { timeout: 90_000 }).catch(() => {});

  const a1 = await askQ(page, 'Which Inbox requests are pending for the OutSystems campaign?');
  console.log('  answer 1:', a1.text.replace(/\s+/g, ' ').slice(0, 400));
  check((await a1.turn.locator('a.ask__chip').count()) > 0 || /\bno\b[^.]*\bpending\b/i.test(a1.text), 'manager: answer links the records it used (or truthfully finds none)');
  const a2 = await askQ(page, 'Who has to approve them?');
  console.log('  answer 2:', a2.text.replace(/\s+/g, ' ').slice(0, 400));
  check(!(await a2.turn.locator('[role=alert]').count()), 'manager: follow-up answered (uses the earlier turn)');
  check(!/\[\s*\]/.test(a1.text + a2.text), 'manager: no empty citation brackets');
  if (shots) await page.screenshot({ path: `${shots}/ask-manager.png` });
  await page.close();
}

// Seller: no email section, Ask still answers.
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await signIn(page, 'dev.seller@indexnine.com');
  await freshBrowserState(page);
  const sellerLabel = await page.getByRole('button', { name: /^Ask, / }).waitFor({ timeout: 20_000 }).then(() => askButton(page).getAttribute('aria-label'), () => 'Ask');
  console.log('  seller badge label:', sellerLabel);
  check(!!sellerLabel && !/email/.test(sellerLabel), 'seller: badge has no email count');
  await askButton(page).click();
  const panel = page.getByRole('complementary', { name: 'Ask' });
  await page.waitForTimeout(2000);
  check((await panel.getByRole('region', { name: 'Email' }).count()) === 0 && !(await panel.getByText(/Latest emails/).count()), 'seller: no email section');
  await page.waitForFunction(() => !document.querySelector('aside.ask')?.textContent?.includes('Reading the records…'), null, { timeout: 90_000 }).catch(() => {});
  const a = await askQ(page, 'What deals do I have?');
  console.log('  seller answer:', a.text.replace(/\s+/g, ' ').slice(0, 300));
  check(!(await a.turn.locator('[role=alert]').count()), 'seller: Ask answers');
  check((await a.turn.locator('a.ask__chip').count()) > 0, 'seller: answer links deals (Used or Looked at)');
  check(!a.text.includes('**'), 'seller: plain text, no markdown');
  if (shots) await page.screenshot({ path: `${shots}/ask-seller.png` });
  await page.close();
}

await browser.close();
process.exit(failed ? 1 : 0);
