/**
 * LOCAL ONLY. Browser smoke test for Phase 1 and the gates screen.
 * Researches one fictional account with MOCK fixture providers (no API keys needed), then drives the UI:
 * research table, cell drawer with quote and source, human override, estimate dialog, and gates with reasons.
 * Run: npx tsx --conditions=react-server scripts/smoke/ui-phase1.ts
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { runAccountResearch } from '../../lib/research/runner';
import { FixtureLLM, FixtureWeb } from '../../tests/fixtures/providers';

process.loadEnvFile?.('.env.local');
const base = process.env.SMOKE_URL ?? 'http://localhost:3000';
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${msg}`); if (!ok) process.exitCode = 1; };

const { data: camp } = await db.from('campaigns').select('id').eq('name', 'OutSystems Exit · wave 3').single();
const campaignId = camp!.id as string;
const d = 'smoke-quarry-lending.example';
await db.from('accounts').delete().eq('domain', d);
const { data: acc } = await db.from('accounts').insert({ name: 'Smoke Quarry Lending', domain: d, industry: 'FinTech', employees: 240, region: 'US-East', country: 'United States', revenue_usd: 150_000_000, revenue_source_kind: 'apollo', technologies: ['OutSystems'], lifecycle: 'Target', source: 'smoke', is_synthetic: true }).select('id').single();
const accountId = acc!.id as string;
await db.from('campaign_accounts').insert({ campaign_id: campaignId, account_id: accountId, status: 'queued' });
const quote = 'Our lending platform runs on OutSystems and we are hiring an OutSystems lead.';
const llm = new FixtureLLM((p) =>
  p.includes('key: runs_outsystems')
    ? { answers: [{ key: 'runs_outsystems', value: 'Confirmed', quote, source_url: `https://${d}/careers`, confidence: 93 }], signals: [] }
    : { answers: [{ key: 'revenue_public', value: '150000000', quote: 'revenue of $150 million', source_url: 'https://press.example/quarry', confidence: 55 }], signals: [] },
);
const web = new FixtureWeb({ db, campaignId, accountId }, { [d]: { links: [`https://${d}/careers`], pages: { [`https://${d}/careers`]: quote, 'https://press.example/quarry': 'Smoke Quarry Lending reported revenue of $150 million.' }, search: { 'annual revenue': [{ url: 'https://press.example/quarry', title: 'Quarry', snippet: 'revenue of $150 million', date: null, source: 'web' }] } } });
const r = await runAccountResearch(db, { campaignId, accountId }, { llm, web });
check(r.status === 'passed', `MOCK research run passed (${r.status} ${r.reason ?? ''})`);

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.goto(`${base}/login`);
await page.fill('input[name=email]', 'dev.campaigns@indexnine.com');
await page.fill('input[name=password]', 'devpassword');
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForURL(/\/home\//);

await page.goto(`${base}/outbound/${campaignId}?tab=research`);
await page.getByRole('button', { name: 'Smoke Quarry Lending: Does this company run OutSystems?' }).click();
check(await page.getByText(quote).first().isVisible(), 'cell drawer shows the quote');
check(await page.getByRole('link', { name: `https://${d}/careers` }).isVisible(), 'cell drawer links the source');
await page.getByRole('button', { name: 'Close' }).click();

await page.getByRole('button', { name: 'Smoke Quarry Lending: What is their annual revenue, from a public source?' }).click();
check(await page.getByRole('button', { name: 'Mark reviewed' }).isVisible(), 'low-confidence revenue answer offers review');
await page.getByRole('button', { name: 'Correct this answer' }).click();
await page.fill('input[name=value]', '152000000');
await page.fill('input[name=source]', 'https://press.example/quarry-annual-report');
await page.getByRole('button', { name: 'Save override' }).click();
for (let i = 0; i < 20; i++) {
  const { data } = await db.from('research_answers').select('overridden_by').eq('account_id', accountId).eq('question_key', 'revenue_public').single();
  if (data?.overridden_by) break;
  await page.waitForTimeout(500);
}
const { data: ov } = await db.from('research_answers').select('value, overridden_by, author').eq('account_id', accountId).eq('question_key', 'revenue_public').single();
check(ov?.value === '152000000' && Boolean(ov?.overridden_by) && ov?.author === 'user', 'override saved with the user');
await page.reload();
check((await page.getByText('Overridden by a person').count()) >= 1, 'overridden cell is marked in the table');

await page.getByRole('button', { name: /Run research/ }).click();
await page.getByText('Firecrawl credits', { exact: true }).waitFor();
check(await page.getByText(/up to \d+ \(\d+ per account/).isVisible(), 'estimate shows credits before a run');
if (!process.env.GEMINI_API_KEY || !process.env.FIRECRAWL_API_KEY) check(await page.getByText(/Cannot run: .*not set/).isVisible(), 'missing API keys are named, run disabled');
await page.getByRole('button', { name: 'Close' }).click();

await page.goto(`${base}/outbound/${campaignId}?tab=gates`);
await page.getByRole('button', { name: 'Run gates' }).click();
await page.getByText(/Gates run for \d+ accounts/).waitFor({ timeout: 60000 });
await page.reload();
check(await page.getByText('Partner-owned until 28 Feb 2027').first().isVisible(), 'partner-locked account fails Gate 1 with reason');
check(await page.getByText('IT services firm').first().isVisible(), 'IT services firm fails Gate 1 with reason');
check((await page.getByText(/Active client/).count()) > 0, 'client account fails Gate 1');
const { data: g } = await db.from('gate_results').select('gate, result, reason').eq('account_id', accountId).order('run_at', { ascending: false }).limit(7);
const g1 = g?.find((x) => x.gate === 1);
check(g1?.result === 'pass', `smoke account passes Gate 1 using the overridden public revenue (${g1?.reason})`);
await browser.close();

// Cleanup the smoke account (cascade removes answers, gates).
await db.from('spend_ledger').delete().eq('account_id', accountId);
await db.from('accounts').delete().eq('id', accountId);
