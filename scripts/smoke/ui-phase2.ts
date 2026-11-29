/**
 * LOCAL ONLY. End-to-end Phase 2 smoke test with MOCK LLM (fixture) and MOCK mail (MAIL_PROVIDER=mock).
 * Run: npx tsx --conditions=react-server scripts/smoke/ui-phase2.ts   (dev server must use the same .env.local)
 */
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';
import { prepareAccount } from '../../lib/outbound/prepare';
import { FixtureLLM } from '../../tests/fixtures/providers';

process.loadEnvFile?.('.env.local');
const base = process.env.SMOKE_URL ?? 'http://localhost:3000';
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const check = (ok: boolean, msg: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${msg}`); if (!ok) process.exitCode = 1; };

const { data: camp } = await db.from('campaigns').select('id').eq('name', 'FinTech wave 3').single();
const campaignId = camp!.id as string;
await db.from('system_state').update({ kill_switch: false, jobs_paused: false }).eq('singleton', true);


async function makeReady(name: string, domain: string, email: string) {
  await db.from('accounts').delete().eq('domain', domain);
  const { data: a } = await db.from('accounts').insert({ name, domain, industry: 'FinTech', employees: 300, region: 'US-East', country: 'United States', revenue_usd: 120_000_000, revenue_source_kind: 'public', revenue_source_url: `https://${domain}/investors`, technologies: ['OutSystems'], lifecycle: 'Target', source: 'smoke', is_synthetic: true }).select('id').single();
  const id = a!.id as string;
  await db.from('campaign_accounts').insert({ campaign_id: campaignId, account_id: id, status: 'passed', stage_reached: 2 });
  const keys = ['runs_outsystems', 'app_estate_size', 'revenue_public', 'migration_intent'];
  await db.from('research_answers').insert(keys.map((k) => ({ account_id: id, campaign_id: campaignId, question_key: k, value: k === 'revenue_public' ? '120000000' : 'Confirmed', quote: 'q', source_url: `https://${domain}/careers`, confidence: 90, status: 'active', expires_at: new Date(Date.now() + 9e9).toISOString() })));
  await db.from('signals').insert({ account_id: id, kind: 'job_post', summary: `${name} is hiring a Java lead to move off OutSystems`, source_url: `https://${domain}/careers`, detected_at: new Date(Date.now() - 5 * 864e5).toISOString(), status: 'active' });
  await db.from('people').insert([
    { account_id: id, full_name: 'Robin Vale', title: 'Chief Technology Officer', email, email_status: 'verified', committee_role: 'champion', status: 'active', is_synthetic: true },
    { account_id: id, full_name: 'Sam Okoro', title: 'Chief Financial Officer', email: `cfo@${domain}`, email_status: 'verified', committee_role: 'economic_buyer', status: 'active', is_synthetic: true },
  ]);
  return id;
}
const llm = new FixtureLLM((p) => {
  const co = p.match(/at (.+?)\n/)?.[1] ?? 'your team';
  const [, desc, result] = p.match(/Proof \(layer 5\): (.+?): (.+)\n/) ?? [, 'a client', 'shipped faster'];
  return { subject: `Moving ${co} off OutSystems`, body: `Hi Robin,\n\nI saw ${co} is hiring a Java lead to move off OutSystems. For a lending business that usually puts licence cost and release speed on the table. For ${desc} we ${result.charAt(0).toLowerCase()}${result.slice(1)}. Would a 2-week Sprint Zero to map your exit be useful?`, angle: 'licence cost exit', claims: [{ text: result, source: 'proof' }, { text: 'hiring a Java lead', source: 'signal' }] };
});

const a1 = await makeReady('Smoke Tidewater Lending', 'smoke-tidewater.example', 'robin@smoke-tidewater.example');
const a2 = await makeReady('Smoke Granite Pay', 'smoke-granite.example', 'robin@smoke-granite.example');
const r1 = await prepareAccount(db, { campaignId, accountId: a1, userId: null }, { llm, skipCommittee: true });
const r2 = await prepareAccount(db, { campaignId, accountId: a2, userId: null }, { llm, skipCommittee: true });
check(r1.status === 'drafted' && r2.status === 'drafted', `two drafts created (${r1.status}, ${r2.status})`);
const { data: owner } = await db.from('campaigns').select('owner_user_id').eq('id', campaignId).single();
const g6 = r1.gates.find((g) => g.gate === 6);
check(g6?.result === 'pass', `gate 6 passes on a clean draft (${g6?.reason})`);

const browser = await chromium.launch({ args: ['--disable-dev-shm-usage'] });
const page = await browser.newPage();
await page.goto(`${base}/login`);
await page.locator('summary').click();
await page.selectOption('select[name=email]', 'dev.campaigns@indexnine.com');
await page.getByRole('button', { name: 'Sign in', exact: true }).click();
await page.waitForURL(/\/home\//);

// Edit draft 1 to add a made-up percentage → proof lock fails.
const art1 = (await db.from('artifacts').select('id').eq('account_id', a1).single()).data!.id;
await page.goto(`${base}/inbox?item=${art1}`);
check(await page.getByText('All guards passed.', { exact: false }).first().isVisible(), 'clean draft shows all guards passed');
await page.getByRole('button', { name: 'Edit' }).click();
const body = await page.locator('textarea').inputValue();
await page.locator('textarea').fill(body.replace('Would a', 'Teams like yours see 47% faster releases. Would a'));
await page.getByRole('button', { name: 'Save and re-check' }).click();
await page.getByText(/Guards failed: .*47%/).waitFor({ timeout: 30000 });
check(true, 'editing in an unverified number fails the proof lock');
await page.getByText(/version 2/).waitFor();
check(await page.getByText(/Unverified number.*47%/).first().isVisible(), 'proof-lock failure shown on the new version');
await page.getByRole('button', { name: 'Edit' }).click();
await page.locator('textarea').fill(body);
await page.getByRole('button', { name: 'Save and re-check' }).click();
await page.getByText('Saved. All guards passed.').waitFor({ timeout: 30000 });
await page.getByText(/version 3/).waitFor();

// Stale proof: mark the cited proof stale → draft 2 blocked at draft (recheck job) and at send.
const art2 = (await db.from('artifacts').select('id, current_version').eq('account_id', a2).single()).data!.id;
const v2 = (await db.from('artifact_versions').select('id').eq('artifact_id', art2).eq('version', 1).single()).data!.id;
const cited = (await db.from('citations').select('proof_item_id').eq('artifact_version_id', v2).not('proof_item_id', 'is', null).limit(1).single()).data!.proof_item_id;
const proof = (await db.from('proof_items').select('id, code').eq('id', cited).single()).data!;
await page.goto(`${base}/inbox?item=${art2}`);
await page.getByRole('button', { name: 'Approve and send' }).click();
await page.waitForTimeout(300);
await db.from('proof_items').update({ status: 'stale' }).eq('id', proof!.id);
// Make sure the executor sees the stale proof: wait for the send job to finish.
for (let i = 0; i < 30; i++) {
  const { data: t } = await db.from('touches').select('status, error').eq('artifact_id', art2).maybeSingle();
  if (t && t.status !== 'queued') break;
  await page.waitForTimeout(1000);
}
const { data: t2 } = await db.from('touches').select('status, error').eq('artifact_id', art2).maybeSingle();
check(t2?.status === 'failed' && new RegExp(`stale proof ${proof.code}`).test(t2.error ?? ''), `stale proof blocks at send (${t2?.status}: ${t2?.error})`);
await page.goto(`${base}/inbox?item=${art1}`);
// Recheck job runs on the worker; drain it via the worker route.
await fetch(`${base}/api/worker`, { method: 'POST', headers: { 'x-worker-secret': process.env.WORKER_SECRET! } });
await page.reload();
check(await page.getByText(new RegExp(`Cites stale proof ${proof.code}`)).first().isVisible(), 'stale proof blocks draft 1 at draft time after the proof changed');
check(await page.getByRole('button', { name: 'Approve and send' }).isDisabled(), 'approve is disabled while a guard fails');

// Restore proof, recheck, approve draft 1 → sent via MOCK mail to the test mailbox.
await db.from('proof_items').update({ status: 'active' }).eq('id', proof!.id);
await fetch(`${base}/api/worker`, { method: 'POST', headers: { 'x-worker-secret': process.env.WORKER_SECRET! } });
await page.reload();
await page.getByRole('button', { name: 'Approve and send' }).click();
await page.getByText(/Sent .* to test-inbox@example.com/).waitFor({ timeout: 40000 });
check(true, 'approved draft sent to the test mailbox only');
const { data: t1 } = await db.from('touches').select('id, status, delivered_to, to_email').eq('artifact_id', art1).single();
check(t1?.delivered_to === 'test-inbox@example.com' && t1?.to_email === 'robin@smoke-tidewater.example', 'real contact recorded, delivery redirected');

await page.getByRole('textbox', { name: 'Simulated reply' }).fill('Please remove me from your list.');
await page.getByRole('button', { name: 'Simulate reply' }).click();
await page.getByText('Classified: unsubscribe').first().waitFor({ timeout: 20000 });
const { data: sup } = await db.from('suppressions').select('reason, until').eq('email', 'robin@smoke-tidewater.example').maybeSingle();
check(sup?.reason === 'unsubscribe' && sup.until === null, 'unsubscribe reply adds a permanent suppression');
const { count: ev } = await db.from('events').select('id', { count: 'exact', head: true }).eq('kind', 'kpi.contacted').eq('ref_id', a1);
check(ev === 1, 'kpi.contacted event written');
check(Boolean(owner), 'campaign has a named approver');
await browser.close();

for (const id of [a1, a2]) {
  await db.from('suppressions').delete().like('email', '%smoke-%');
  await db.from('spend_ledger').delete().eq('account_id', id);
  await db.from('accounts').delete().eq('id', id);
}
