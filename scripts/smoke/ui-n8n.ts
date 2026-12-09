/**
 * Smoke test for the n8n bridge UI (PHASE_N8N_BRIDGE.md section 7) against LOCAL Supabase. It starts a fake n8n on
 * 127.0.0.1:5899 that answers the four webhooks with the contract shapes, so no real n8n is called.
 *
 * Start the dev server with test-only values (never real secrets):
 *   N8N_WEBHOOK_BASE_URL=http://127.0.0.1:5899/webhook N8N_WEBHOOK_SECRET=smoke-webhook-secret \
 *   N8N_INGEST_SECRET=smoke-ingest-secret NEXT_PUBLIC_DEV_LOGIN=true npm run dev
 * then: npx tsx --conditions=react-server scripts/smoke/ui-n8n.ts   (SHOTS=<dir> saves screenshots)
 *
 * Uses the synthetic fixture tests/fixtures/n8n-sync.example.json and removes what it created.
 */
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Page } from 'playwright';
import { VD_CAMPAIGN_NAME } from '../../lib/integrations/n8n/constants';
import { ensureCampaign, ensureProofItems } from '../../lib/integrations/n8n/setup';

process.loadEnvFile?.('.env.local');
const base = process.env.BASE_URL ?? 'http://localhost:3000';
const shots = process.env.SHOTS;
const WEBHOOK_SECRET = 'smoke-webhook-secret';
const INGEST_SECRET = 'smoke-ingest-secret';
let failed = 0;
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`); if (!ok) failed++; };
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const fixture = JSON.parse(readFileSync('tests/fixtures/n8n-sync.example.json', 'utf8'));
const DOMAINS = fixture.items.map((i: { account: { domain: string } }) => i.account.domain.replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, ''));

// Fake n8n -------------------------------------------------------------------------------------------------------
const seen: { method: string; path: string; secret: string | undefined; body: unknown }[] = [];
const counts = (n: number) => ({ total: n, byStatus: { new: n - 1, done: 1 } });
const fake = createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c));
  req.on('end', () => {
    const path = (req.url ?? '').replace(/^\/webhook/, '');
    seen.push({ method: req.method ?? '', path, secret: req.headers['x-gtm-secret'] as string | undefined, body: raw ? JSON.parse(raw) : undefined });
    const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.headers['x-gtm-secret'] !== WEBHOOK_SECRET) return send(401, { error: 'bad secret' });
    if (req.method === 'GET' && path === '/gtm/status') return send(200, { tables: { vendors: counts(4), mentions: counts(12), accounts: counts(7), contacts: counts(15), sequences: counts(9) }, lastRunAt: new Date().toISOString() });
    if (req.method === 'POST' && path === '/gtm/run') return send(200, { started: true, stage: (JSON.parse(raw) as { stage: string }).stage });
    if (req.method === 'POST' && path === '/gtm/vendors') return send(200, { accepted: 1, skippedExisting: [] });
    send(404, { error: 'not found' });
  });
});
await new Promise<void>((r) => fake.listen(5899, '127.0.0.1', r));

async function signIn(page: Page, email: string) {
  await page.goto(`${base}/login`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', 'devpassword');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(/\/home\//, { timeout: 90_000 });
}
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };

async function cleanup(created: { campaign: boolean; proofs: string[] }, campaignId: string | null) {
  const { data: accs } = await db.from('accounts').select('id').in('domain', DOMAINS);
  const ids = (accs ?? []).map((a) => a.id);
  if (ids.length) {
    const { data: arts } = await db.from('artifacts').select('id').in('account_id', ids);
    if (arts?.length) await db.from('jobs').delete().eq('kind', 'n8n.feedback').in('payload->>artifactId', arts.map((a) => a.id));
    await db.from('artifacts').delete().in('account_id', ids);
    await db.from('people').delete().in('account_id', ids);
    await db.from('accounts').delete().in('id', ids);
  }
  if (created.proofs.length) await db.from('proof_items').delete().in('code', created.proofs);
  if (created.campaign && campaignId) await db.from('campaigns').delete().eq('id', campaignId);
}

const created = { campaign: false, proofs: [] as string[] };
let campaignId: string | null = null;
const browser = await chromium.launch();
try {
  const { data: existing } = await db.from('campaigns').select('id').eq('name', VD_CAMPAIGN_NAME).maybeSingle();
  const { data: mb } = await db.from('mailboxes').select('address').eq('status', 'active').limit(1).single();
  const plan = await ensureCampaign(db, { N8N_CAMPAIGN_OWNER_EMAIL: 'dev.campaigns@indexnine.com', TEST_SENDER_MAILBOX: mb!.address }, { apply: true });
  campaignId = plan.campaignId;
  created.campaign = !existing;
  created.proofs = (await ensureProofItems(db, { apply: true, activate: true })).created;
  await cleanup({ campaign: false, proofs: [] }, null); // leftovers of an earlier run

  // n8n pushes the fixture --------------------------------------------------------------------------------------
  const sync = await fetch(`${base}/api/integrations/n8n/sync`, { method: 'POST', headers: { authorization: `Bearer ${INGEST_SECRET}`, 'content-type': 'application/json' }, body: JSON.stringify(fixture) });
  const res = (await sync.json()) as { results?: { status: string }[] };
  check(sync.status === 200 && res.results?.every((r) => r.status === 'created') === true, `sync created both fixture items (HTTP ${sync.status})`);
  const wrong = await fetch(`${base}/api/integrations/n8n/sync`, { method: 'POST', headers: { authorization: 'Bearer nope', 'content-type': 'application/json' }, body: '{}' });
  check(wrong.status === 401, 'sync refuses a wrong token (not redirected to /login)');

  // Operator: panel, run a stage, add a vendor ------------------------------------------------------------------
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signIn(page, 'dev.campaigns@indexnine.com');
  await page.goto(`${base}/outbound/${campaignId}`);
  check(await page.getByRole('link', { name: 'Vendor displacement (n8n)' }).getAttribute('aria-current') === 'page', 'the n8n tab opens by default on this campaign');
  await page.getByRole('rowheader', { name: 'Sequences' }).waitFor({ timeout: 60_000 });
  check(await page.getByRole('row', { name: /Sequences\s+9/ }).count() === 1, 'pipeline counts from GET /gtm/status');
  check(await page.getByText(/Last updated/).count() === 1, '"last updated" time shown');
  await shot(page, 'n8n-panel');

  // Research briefs (PHASE_CLAUDE_RESEARCH.md section 5): on the tab, then on the account page --------------------
  const briefs = page.getByRole('region', { name: /Research briefs/ });
  check(await briefs.getByText('Fixture Freight Co').count() === 1, 'research brief listed for the account that sent one');
  check(await briefs.getByText(/Researched by fixture-model-1 · .* · 2 sources/).count() === 1, 'the list says which model researched it and how many sources');
  await briefs.getByText('Fixture Freight Co').click();
  check(await briefs.getByRole('link', { name: 'fixture-freight.example/news' }).count() === 1, 'expanded brief lists its sources as links');
  check(await briefs.getByText(/Vendor Probe Services/).count() === 0 && await briefs.getByText(/an outside partner runs the portal/).count() === 1, 'the vendor is scrubbed out of the stored brief');
  await shot(page, 'n8n-briefs');
  await briefs.getByRole('link', { name: 'Open the account' }).click();
  await page.waitForURL(/\/crm\/accounts\/.+tab=research/);
  const card = page.getByRole('region', { name: 'Research brief' });
  check(await card.getByRole('heading', { name: 'Fixture brief' }).count() === 1, 'account page Research tab shows the brief');
  check(await card.getByText(/Researched by fixture-model-1/).count() === 1, 'account page shows which model researched it');
  check(await page.getByRole('cell', { name: 'account brief' }).count() === 0, 'brief rows are not repeated in the answers table');
  await shot(page, 'account-brief');
  await page.goto(`${base}/outbound/${campaignId}`);
  await page.getByRole('button', { name: '1c Filter and match' }).click();
  const dialog = page.getByRole('alertdialog');
  check(await dialog.getByText('Start 1c Filter and match in n8n?').count() === 1, 'run stage asks for confirmation');
  await dialog.getByRole('button', { name: 'Start' }).click();
  await page.getByText(/started in n8n/).waitFor({ timeout: 30_000 });
  const run = seen.find((s) => s.path === '/gtm/run');
  check(run?.method === 'POST' && (run.body as { stage: string }).stage === '1c' && run.secret === WEBHOOK_SECRET, 'POST /gtm/run {stage:"1c"} with X-GTM-Secret');
  await page.getByLabel('Name').first().fill('Vendor Probe Services');
  await page.getByLabel('Website').first().fill('vendor-probe.example');
  await page.getByRole('button', { name: /Send 1 to n8n/ }).click();
  await page.getByText(/1 vendor accepted/).waitFor({ timeout: 30_000 });
  const v = seen.find((s) => s.path === '/gtm/vendors');
  check(JSON.stringify(v?.body) === JSON.stringify({ vendors: [{ name: 'Vendor Probe Services', website: 'vendor-probe.example', reviewUrls: '' }] }), 'POST /gtm/vendors with the form rows');

  // Inbox filtered to the n8n cohort -----------------------------------------------------------------------------
  await page.getByRole('link', { name: 'Open the n8n drafts in the Inbox' }).click();
  await page.waitForURL(/\/inbox\?cohort=/);
  await page.getByText('Cohort: (n8n)').waitFor();
  const list = page.getByRole('region', { name: 'Inbox items' });
  check(await list.getByText('Fixture Freight Co').count() === 1 && await list.getByText('Sample Dealer Supply').count() === 1, 'both step-1 drafts listed; steps 2 and 3 are not');
  check(await page.getByText('Drafted in n8n').count() >= 1, 'author shown as n8n');
  check(await page.getByText('AI judge skipped: real prospect data, free-tier Gemini').count() === 1, 'the judge-skip guard row is visible');
  await list.getByText('Sample Dealer Supply').click();
  await page.getByText('n8n rule check').waitFor();
  check(await page.getByText('email 1: question could be shorter').count() === 1, 'n8n lint issues next to the guard results');
  await shot(page, 'n8n-inbox');
  await ctx.close();

  // Seller: sees the counts, not the controls --------------------------------------------------------------------
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await signIn(p2, 'dev.seller@indexnine.com');
  await p2.goto(`${base}/outbound/${campaignId}`);
  await p2.getByRole('rowheader', { name: 'Sequences' }).waitFor({ timeout: 60_000 });
  check(await p2.getByRole('heading', { name: 'Run a stage' }).count() === 0 && await p2.getByRole('heading', { name: 'Add vendors' }).count() === 0, 'non-operator sees no Run stage or Add vendors');
  await shot(p2, 'n8n-panel-seller');
  await ctx2.close();
} finally {
  await browser.close();
  fake.close();
  await cleanup(created, campaignId);
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
