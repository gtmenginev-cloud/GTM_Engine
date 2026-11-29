/**
 * MOCK: demo dataset so every screen looks like design/screens. LOCAL / DEMO ONLY. Run after the seed and dev users:
 *   npx tsx --conditions=react-server scripts/demo/load.ts
 * Everything goes through the real code paths where they exist: drafts are checked by the real guards, gates are
 * computed by the real gate code, replies go through the real classifier and DB triggers. Spend rows and dates are
 * invented. All companies and people are fictional (lib/demo/names.ts); every row is is_synthetic = true.
 */
import { createClient } from '@supabase/supabase-js';
import { footer } from '../../lib/drafts/footer';
import { runAndSaveGates } from '../../lib/gates/run';
import { runGuards } from '../../lib/guards/run';
import { processIncoming } from '../../lib/pipeline/execute';
import { loadEffectiveRecipe } from '../../lib/research/load';

process.loadEnvFile?.(process.env.DEMO_ENV_FILE ?? '.env.local'); // DEMO_ENV_FILE=.env to load into the hosted project
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const must = <T,>(r: { data: T; error: { message: string } | null }, what: string): NonNullable<T> => { if (r.error || r.data === null) throw new Error(`${what}: ${r.error?.message}`); return r.data as NonNullable<T>; };

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const ago = (d: number, h = 10) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();

const { count: already } = await db.from('events').select('id', { count: 'exact', head: true }).eq('kind', 'demo.loaded');
if (already) { console.log('Demo data already loaded. Run npm run db:reset for a fresh copy.'); process.exit(0); }

// ---------------------------------------------------------------- users and campaigns
const uid = async (email: string) => (await db.from('profiles').select('user_id').eq('email', email).maybeSingle()).data?.user_id ?? null;
// Hosted projects have no dev users: fall back to the first real user holding the role (null if nobody has signed in yet).
const byRole = async (role: string) => (await db.from('user_roles').select('user_id').eq('role', role).limit(1).maybeSingle()).data?.user_id ?? null;
const U = { manager: (await uid('dev.manager@indexnine.com')) ?? (await byRole('manager')), campaigns: (await uid('dev.campaigns@indexnine.com')) ?? (await byRole('campaigns')), seller: (await uid('dev.seller@indexnine.com')) ?? (await byRole('seller')), seller2: (await uid('dev.seller2@indexnine.com')) ?? (await byRole('seller')) };
const camps = must(await db.from('campaigns').select('id, name, offer_id'), 'campaigns');
const C = (name: string) => camps.find((c) => c.name === name)!.id as string;
const W3 = C('OutSystems Exit · wave 3'), VERT = C('AI-First Testing · verticals'), CU = C('AI-First Testing · credit unions'), EU = C('OutSystems Exit · Europe'), PA = C('OutSystems via Partner A'), RF = C('Robot Framework displacement');
await db.from('campaigns').update({ owner_user_id: U.campaigns }).neq('name', 'OutSystems via Partner A');
await db.from('campaigns').update({ owner_user_id: null }).eq('name', 'OutSystems via Partner A');
await db.from('mailboxes').update({ address: 'ceo-sender@indexnine.example', provider: 'graph' }).neq('id', '00000000-0000-0000-0000-000000000000');
const proofs = must(await db.from('proof_items').select('id, code, result_text, anon_descriptor, status'), 'proofs');
const P = (code: string) => proofs.find((p) => p.code === code)!;

// ---------------------------------------------------------------- hero accounts (the names in the designs, replaced)
type Hero = { name: string; domain: string; industry: string; employees: number; region: string; country: string; revenue: number | null; revKind: 'public' | 'apollo' | null; lifecycle: string; tier: string; owner: string | null; source: string; tech?: string[] };
const heroes: Record<string, Hero> = {
  okapi: { name: 'Okapi Lending', domain: 'okapilending.example', industry: 'FinTech', employees: 220, region: 'US-East', country: 'United States', revenue: 180e6, revKind: 'public', lifecycle: 'Open opportunity', tier: '1', owner: U.seller, source: 'Referral', tech: ['OutSystems', 'Azure'] },
  quill: { name: 'Quillfeather Payments', domain: 'quillfeather.example', industry: 'FinTech', employees: 310, region: 'US-East', country: 'United States', revenue: 140e6, revKind: 'public', lifecycle: 'Engaged', tier: '1', owner: U.campaigns, source: 'Outbound', tech: ['OutSystems'] },
  lark: { name: 'Larkspur Logistics', domain: 'larkspurlogistics.example', industry: 'Logistics', employees: 410, region: 'US-Central', country: 'United States', revenue: 260e6, revKind: 'public', lifecycle: 'Engaged', tier: '2', owner: null, source: 'Partner', tech: ['OutSystems'] },
  corbin: { name: 'Corbin Health', domain: 'corbinhealth.example', industry: 'Healthcare', employees: 380, region: 'US-South', country: 'United States', revenue: 210e6, revKind: 'apollo', lifecycle: 'Engaged', tier: '2', owner: U.seller, source: 'Inbound', tech: ['OutSystems'] },
  tamarind: { name: 'Tamarind Freight', domain: 'tamarindfreight.example', industry: 'Logistics', employees: 260, region: 'US-West', country: 'United States', revenue: 95e6, revKind: 'public', lifecycle: 'Open opportunity', tier: '1', owner: U.seller, source: 'Outbound', tech: ['OutSystems'] },
  marigold: { name: 'Marigold PropTech', domain: 'marigoldproptech.example', industry: 'PropTech', employees: 150, region: 'US-East', country: 'United States', revenue: 60e6, revKind: 'public', lifecycle: 'Target', tier: '2', owner: U.campaigns, source: 'Apollo' },
  bluebell: { name: 'Bluebell Credit Union', domain: 'bluebellcu.example', industry: 'Credit unions', employees: 340, region: 'US-Central', country: 'United States', revenue: 120e6, revKind: 'public', lifecycle: 'Open opportunity', tier: '1', owner: U.seller, source: 'Referral' },
  saltmarsh: { name: 'Saltmarsh Retail', domain: 'saltmarshretail.example', industry: 'Retail', employees: 480, region: 'US-East', country: 'United States', revenue: 300e6, revKind: 'public', lifecycle: 'Current client', tier: '1', owner: U.seller2, source: 'Inbound 2024' },
  fernhill: { name: 'Fernhill Media', domain: 'fernhillmedia.example', industry: 'Media', employees: 200, region: 'UK', country: 'United Kingdom', revenue: 40e6, revKind: 'public', lifecycle: 'Past client', tier: '2', owner: U.seller, source: 'Outbound 2023' },
  thistle: { name: 'Thistle Insurance', domain: 'thistleinsurance.example', industry: 'Insurance', employees: 190, region: 'US-East', country: 'United States', revenue: 70e6, revKind: 'public', lifecycle: 'Target', tier: '2', owner: U.campaigns, source: 'Apollo' },
  paperkite: { name: 'Paperkite Studio', domain: 'paperkite.example', industry: 'Agency', employees: 12, region: 'US-West', country: 'United States', revenue: null, revKind: null, lifecycle: 'Excluded', tier: '3', owner: null, source: 'Clutch' },
};
const H: Record<string, string> = {};
for (const [k, h] of Object.entries(heroes)) {
  const r = must(await db.from('accounts').insert({ name: h.name, domain: h.domain, industry: h.industry, employees: h.employees, region: h.region, country: h.country, revenue_usd: h.revenue, revenue_source_kind: h.revKind, revenue_source_url: h.revKind === 'public' ? `https://news.example/${h.domain.split('.')[0]}-results` : null, technologies: h.tech ?? [], lifecycle: h.lifecycle, tier: h.tier, owner_user_id: h.owner, source: h.source, is_synthetic: true }).select('id').single(), h.name);
  H[k] = r.id;
}
await db.from('account_locks').insert([
  { account_id: H.lark, lock_type: 'partner', held_by: 'Partner A', until: '2027-02-28T00:00:00Z', is_synthetic: true },
  { account_id: H.saltmarsh, lock_type: 'client', held_by: 'account-management', until: null, is_synthetic: true },
]);
await db.from('billing_records').insert([
  ...[1, 2, 3, 4, 5, 6].map((m) => ({ account_id: H.saltmarsh, period: new Date(Date.UTC(2026, 10 - m + 1, 1)).toISOString().slice(0, 10), amount: 62000, is_synthetic: true })),
  ...[2, 3, 4, 5].map((m) => ({ account_id: H.fernhill, period: new Date(Date.UTC(2026, 10 - m, 1)).toISOString().slice(0, 10), amount: 24000, is_synthetic: true })),
]);

const PEOPLE: Record<string, [string, string, string][]> = {
  okapi: [['Nora Quinn', 'VP Engineering', 'champion'], ['Dana Ortiz', 'Chief Technology Officer', 'economic_buyer'], ['Leo Brandt', 'Head of QA', 'influencer'], ['Ana Ruiz', 'Chief Financial Officer', 'economic_buyer'], ['Marcus Hale', 'Director of Engineering', 'technical_buyer']],
  quill: [['Omar Siddiqui', 'Chief Technology Officer', 'champion'], ['Lena Novak', 'Chief Financial Officer', 'economic_buyer']],
  tamarind: [['David Chen', 'VP Engineering', 'champion'], ['Sam Okafor', 'Chief Information Officer', 'economic_buyer']],
  marigold: [['Priscilla Moss', 'Head of IT', 'champion'], ['Ivan Holt', 'Chief Financial Officer', 'economic_buyer']],
  corbin: [['Grace Lin', 'Chief Technology Officer', 'champion'], ['Paul Weir', 'Chief Financial Officer', 'economic_buyer']],
  lark: [['Hugo Bell', 'Chief Technology Officer', 'champion'], ['Rita Cole', 'Chief Financial Officer', 'economic_buyer']],
  bluebell: [['Ana Silva', 'VP Engineering', 'champion'], ['Tess Marlow', 'Chief Financial Officer', 'economic_buyer']],
  thistle: [['Ben Ashford', 'Head of IT', 'champion']],
};
const personId: Record<string, string> = {};
for (const [k, ps] of Object.entries(PEOPLE)) {
  for (const [name, title, role] of ps) {
    const r = must(await db.from('people').insert({ account_id: H[k], full_name: name, title, email: `${name.split(' ')[0].toLowerCase()}@${heroes[k].domain}`, email_status: 'verified', committee_role: role, status: 'active', seniority: 'c_suite', enriched_at: ago(1 + Math.floor(rand() * 20)), is_synthetic: true }).select('id').single(), name);
    personId[`${k}:${role}`] ??= r.id;
  }
}

// ---------------------------------------------------------------- wave 3 membership: 6 heroes + 58 seed targets
const pool = must(await db.from('accounts').select('id, name, domain, employees, industry').eq('lifecycle', 'Target').eq('source', 'seed').like('region', 'US%').gte('employees', 60).lte('employees', 480).in('industry', ['FinTech', 'Logistics', 'Healthcare', 'SaaS', 'PropTech', 'Retail']).order('name'), 'pool');
const { data: locked } = await db.from('account_locks').select('account_id');
const free = pool.filter((a) => !(locked ?? []).some((l) => l.account_id === a.id));
const w3gen = free.slice(0, 58);
const w3set = new Set(w3gen.map((a) => a.id));
const loose = must(await db.from('accounts').select('id, name, domain, employees, industry').eq('lifecycle', 'Target').eq('source', 'seed').like('region', 'US%').gte('employees', 50).order('domain'), 'loose')
  .filter((a) => !w3set.has(a.id) && !(locked ?? []).some((l) => l.account_id === a.id));
const vertGen = loose.slice(0, 70);
const w3Ids = [H.okapi, H.quill, H.lark, H.corbin, H.tamarind, H.marigold, ...w3gen.map((a) => a.id)];

// Research answers. Hero values are the ones in the design (renamed); generated accounts get plausible values.
type A = [key: string, value: string, label: string, conf: number, quote?: string];
const HERO_ANSWERS: Record<string, A[]> = {
  okapi: [['runs_outsystems', 'Confirmed', '4 job posts', 94, 'Our lending platform runs on OutSystems and we are hiring to maintain it.'], ['app_estate_size', '~60 apps', 'Job post text', 70], ['licence_renewal', 'Renews March', 'VP Eng reply', 90], ['revenue_public', '$180M', 'Press release', 85], ['migration_intent', 'Hiring Java team', 'Job posts', 94]],
  quill: [['runs_outsystems', 'Confirmed', 'TheirStack + jobs', 90], ['app_estate_size', 'Unknown', 'No source found', 0], ['licence_renewal', 'None found', '-', 0], ['revenue_public', '$140M', 'Funding news', 80], ['migration_intent', '3 migration roles', 'Job posts', 90]],
  lark: [['runs_outsystems', 'Likely', 'Developer profiles', 72], ['app_estate_size', '~25 apps', 'Case study', 65], ['licence_renewal', 'None found', '-', 0], ['revenue_public', '$260M', 'Annual report', 90], ['migration_intent', 'New CTO, 40 days', 'LinkedIn', 85]],
  corbin: [['runs_outsystems', 'Confirmed', 'OutSystems case study', 95], ['app_estate_size', '~120 modules', 'Case study', 80], ['licence_renewal', 'None found', '-', 0], ['revenue_public', 'Unknown', 'Apollo only', 0], ['migration_intent', 'Visited our page 3x', 'Site visits', 99]],
  tamarind: [['runs_outsystems', 'Confirmed', 'Job posts', 88], ['app_estate_size', '~40 apps', 'Job post text', 60], ['licence_renewal', 'Budget cycle Jan', 'Earnings call', 70], ['revenue_public', '$95M', 'Press', 80], ['migration_intent', 'Cloud move announced', 'Press', 85]],
  marigold: [['runs_outsystems', 'Likely', 'Developer profiles', 68], ['app_estate_size', 'Unknown', 'No source found', 0], ['licence_renewal', 'None found', '-', 0], ['revenue_public', '$60M', 'Funding news', 75], ['migration_intent', 'None found', '-', 0]],
};
const answerRows = (accountId: string, domain: string, rows: A[], reviewed: boolean) => rows.map(([key, value, label, conf, quote]) => ({
  account_id: accountId, campaign_id: W3, question_key: key, value, source_label: label, confidence: conf,
  quote: value === 'Unknown' || value === 'None found' ? null : quote ?? `${value} (${label.toLowerCase()})`,
  source_url: value === 'Unknown' || value === 'None found' ? null : `https://${domain}/${key === 'revenue_public' ? 'news' : 'careers'}`,
  status: conf > 0 && conf < 70 && !reviewed ? 'draft' : 'active', reviewed_by: reviewed && conf < 70 ? U.campaigns : null,
  retrieved_at: ago(Math.floor(rand() * 20) + 2), expires_at: ago(-80), author: 'agent', cost: { firecrawl_credits: 2, tokens: 900, demo: true }, is_synthetic: true,
}));
const rows: Record<string, unknown>[] = [];
rows.push(...answerRows(H.okapi, heroes.okapi.domain, HERO_ANSWERS.okapi, false), ...answerRows(H.quill, heroes.quill.domain, HERO_ANSWERS.quill, false),
  ...answerRows(H.lark, heroes.lark.domain, HERO_ANSWERS.lark, false), ...answerRows(H.corbin, heroes.corbin.domain, HERO_ANSWERS.corbin, false),
  ...answerRows(H.tamarind, heroes.tamarind.domain, HERO_ANSWERS.tamarind, true), ...answerRows(H.marigold, heroes.marigold.domain, HERO_ANSWERS.marigold, false));
const researched = w3gen.slice(0, 52);
researched.forEach((a, i) => {
  const lowConf = i % 13 === 5; // a few cells for review
  const runs = i % 11 === 3 ? 'No' : pick(['Confirmed', 'Confirmed', 'Likely']);
  rows.push(...answerRows(a.id, a.domain, [
    ['runs_outsystems', runs, pick(['Job posts', 'TheirStack + jobs', 'Developer profiles', 'Careers page']), runs === 'Likely' ? 74 : 88],
    ['app_estate_size', `~${10 + Math.floor(rand() * 90)} apps`, pick(['Job post text', 'Case study', 'Engineering blog']), lowConf ? 55 : 72],
    ['licence_renewal', pick(['None found', 'None found', 'Renews Q2', 'Budget cycle Jan']), pick(['-', 'Earnings call']), 70],
    ['revenue_public', `$${55 + Math.floor(rand() * 300)}M`, pick(['Press release', 'Funding news', 'Annual report']), 82],
    ['migration_intent', pick(['Hiring Java team', '2 migration roles', 'New CTO, 60 days', 'Cloud move announced']), pick(['Job posts', 'Press', 'LinkedIn']), 85],
  ], false));
});
must(await db.from('research_answers').insert(rows).select('id'), 'answers');

// Membership and research status.
const w3status = (id: string): { status: string; stage: number; reason: string | null } => {
  if (id === H.corbin) return { status: 'failed', stage: 2, reason: 'What is their annual revenue, from a public source? Revenue only from Apollo' };
  if (id === H.lark) return { status: 'stopped', stage: 0, reason: 'Partner-owned until 28 Feb 2027' };
  const g = w3gen.findIndex((a) => a.id === id);
  if (g >= 52) return { status: 'queued', stage: -1, reason: null };
  if (g >= 0 && g % 11 === 3) return { status: 'stopped', stage: 1, reason: 'Does this company run OutSystems? No (needs Confirmed or Likely)' };
  return { status: 'passed', stage: 2, reason: null };
};
await db.from('campaign_accounts').insert(w3Ids.map((id) => ({ campaign_id: W3, account_id: id, ...((s) => ({ status: s.status, stage_reached: s.stage, stop_reason: s.reason }))(w3status(id)), is_synthetic: true })));

// Signals: hero signals from the designs, plus a live signal for researched accounts.
const SIG: [string, string, string, number][] = [
  ['okapi', 'job_post', '4 OutSystems maintenance roles posted', 18], ['quill', 'job_post', 'Posted 3 OutSystems migration roles', 2],
  ['tamarind', 'site_visit', 'Visited the OutSystems migration page 3 times', 4], ['marigold', 'review', 'App store reviews mention release bugs', 6],
  ['lark', 'new_leader', 'New CTO, 40 days in seat', 40], ['corbin', 'site_visit', 'Visited our OutSystems page 3 times', 9], ['bluebell', 'new_leader', 'New VP Engineering, 30 days in seat', 30],
];
const sigRows = SIG.map(([k, kind, summary, d]) => ({ account_id: H[k], kind, summary, source_url: `https://${heroes[k].domain}/careers`, confidence: 90, detected_at: ago(d), expires_at: ago(d - 60), status: 'active', is_synthetic: true }));
for (const a of researched) sigRows.push({ account_id: a.id, kind: 'job_post', summary: pick(['Hiring a Java lead to move off OutSystems', 'Posted OutSystems maintenance roles', 'Announced a move to a cloud-native platform', 'Hiring .NET engineers for a platform migration']), source_url: `https://${a.domain}/careers`, confidence: 85, detected_at: ago(3 + Math.floor(rand() * 40)), expires_at: ago(-30), status: 'active', is_synthetic: true });
const sigs = must(await db.from('signals').insert(sigRows).select('id, account_id, summary, detected_at'), 'signals');
await db.from('events').insert(sigs.map((s) => ({ actor: 'agent', kind: 'kpi.signal', ref_table: 'accounts', ref_id: s.account_id, data: { campaign_id: W3 }, at: s.detected_at, is_synthetic: true })));

// Buying committee with verified work email for researched accounts (most of them).
for (const [i, a] of researched.entries()) {
  if (i % 9 === 7) continue; // some accounts still miss an economic buyer
  const { data: ppl } = await db.from('people').select('id, committee_role').eq('account_id', a.id);
  const champ = ppl?.find((p) => p.committee_role === 'champion') ?? ppl?.[0];
  const econ = ppl?.find((p) => p.committee_role === 'economic_buyer' && p.id !== champ?.id) ?? ppl?.find((p) => p.id !== champ?.id);
  if (champ) await db.from('people').update({ committee_role: 'champion', email_status: 'verified', status: 'active' }).eq('id', champ.id);
  if (econ) await db.from('people').update({ committee_role: 'economic_buyer', email_status: 'verified', status: 'active' }).eq('id', econ.id);
}
// Make sure no chosen demo contact is accidentally suppressed by the seed.
await db.from('suppressions').delete().in('domain', [...researched.map((a) => a.domain)]);

// ---------------------------------------------------------------- drafts, approvals, sends
const recipeW3 = await loadEffectiveRecipe(db, W3);
const mailbox = recipeW3.chain.campaign.sender_mailbox_id;
async function contact(accountId: string, role = 'champion') {
  const { data } = await db.from('people').select('id, full_name, title, email').eq('account_id', accountId).eq('committee_role', role).eq('status', 'active').limit(1).maybeSingle();
  return data;
}
async function makeDraft(o: { campaignId: string; accountId: string; accountName: string; person: { id: string; full_name: string }; proofCode: string; cohort: string; approver: string | null; daysAgo: number; ownerName: string }) {
  const proof = P(o.proofCode);
  const { data: sig } = await db.from('signals').select('id, summary, source_url').eq('account_id', o.accountId).order('detected_at', { ascending: false }).limit(1).maybeSingle();
  const first = o.person.full_name.split(' ')[0];
  const subject = `${o.accountName.split(' ')[0]}: ${o.proofCode.startsWith('PV-A3') ? 'release speed without the bugs' : 'leaving OutSystems before renewal'}`;
  const body = `Hi ${first},\n\nSaw ${o.accountName} ${sig ? sig.summary.charAt(0).toLowerCase() + sig.summary.slice(1) : 'is growing its engineering team'}. Running two platforms at once is usually where data-parity bugs creep in.\n\nWe helped ${proof.anon_descriptor}: ${proof.result_text.charAt(0).toLowerCase()}${proof.result_text.slice(1)}.\n\nWould a 2-week Sprint Zero to map your path be useful? Happy to share our low-code exit blueprint first.${footer(o.ownerName)}`;
  const art = must(await db.from('artifacts').insert({ kind: 'email', account_id: o.accountId, person_id: o.person.id, campaign_id: o.campaignId, sequence_step: 1, cohort: o.cohort, angle: 'licence cost exit', author_kind: 'agent', status: 'pending_approval', created_at: ago(o.daysAgo), is_synthetic: true }).select('id').single(), 'artifact');
  const ver = must(await db.from('artifact_versions').insert({ artifact_id: art.id, version: 1, subject, body, confidence: 80 + Math.floor(rand() * 10), model: 'demo' }).select('id').single(), 'version');
  await db.from('citations').insert([
    { artifact_version_id: ver.id, claim_text: proof.result_text, proof_item_id: proof.id },
    ...(sig ? [{ artifact_version_id: ver.id, claim_text: sig.summary, signal_id: sig.id, source_url: sig.source_url }] : []),
  ]);
  const g = await runGuards(db, art.id, ver.id, 'draft', { judge: false });
  await db.from('approvals').insert({ artifact_id: art.id, approver_user_id: o.approver, state: 'pending', created_at: ago(o.daysAgo) });
  return { artifactId: art.id, versionId: ver.id, subject, body, failed: g.filter((x) => x.result === 'fail').length };
}
async function send(d: { artifactId: string; subject: string; body: string }, campaignId: string, accountId: string, personId: string, email: string, daysAgo: number, approver: string | null) {
  const at = ago(daysAgo);
  await db.from('approvals').update({ state: 'approved', decided_by: approver, decided_at: at, snapshot: { version: 1, subject: d.subject, body: d.body, demo: true } }).eq('artifact_id', d.artifactId);
  await db.from('artifacts').update({ status: 'sent' }).eq('id', d.artifactId);
  const t = must(await db.from('touches').insert({ artifact_id: d.artifactId, mailbox_id: mailbox, to_email: email, delivered_to: 'test-inbox@example.com', provider: 'mock', status: 'sent', sent_at: at, provider_message_id: `mock-${d.artifactId}`, provider_thread_id: `mock-thread-${d.artifactId}`, is_synthetic: true }).select('id').single(), 'touch');
  await db.from('campaign_accounts').update({ status: 'contacted' }).eq('campaign_id', campaignId).eq('account_id', accountId);
  const { data: seq } = await db.from('sequences').select('id').eq('campaign_id', campaignId).limit(1).maybeSingle();
  if (seq) await db.from('sequence_enrollments').insert({ person_id: personId, sequence_id: seq.id, current_step: 1, status: 'active', created_at: at, is_synthetic: true });
  await db.from('activities').insert({ account_id: accountId, person_id: personId, kind: 'email', direction: 'out', summary: `Sent: ${d.subject} [MOCK: not delivered]`, occurred_at: at, source_ref: `touch:${t.id}`, author: 'system', is_synthetic: true });
  await db.from('events').insert({ actor: 'system', kind: 'kpi.contacted', ref_table: 'accounts', ref_id: accountId, data: { campaign_id: campaignId }, at, is_synthetic: true });
  return t.id as string;
}

const passed = researched.filter((a) => w3status(a.id).status === 'passed');
const ownerName = 'Arjun Mehta';
const W3_PROOFS = ['PV-A4-02', 'PV-A4-03', 'PV-A4-04', 'PV-A4-05', 'PV-A4-06'];
// 31 contacted in wave 3: Okapi, Quillfeather, Tamarind and 28 generated accounts.
const sendList = [{ id: H.okapi, name: heroes.okapi.name }, { id: H.quill, name: heroes.quill.name }, { id: H.tamarind, name: heroes.tamarind.name }, ...passed.slice(0, 28).map((a) => ({ id: a.id, name: a.name }))];
const touchByAccount: Record<string, string> = {};
for (const [i, a] of sendList.entries()) {
  const p = await contact(a.id);
  if (!p?.email) continue;
  const d = await makeDraft({ campaignId: W3, accountId: a.id, accountName: a.name, person: p, proofCode: W3_PROOFS[i % 5], cohort: 'US mid-market › OutSystems Exit · wave 3 · step 1', approver: U.campaigns, daysAgo: 22 - (i % 20), ownerName });
  touchByAccount[a.id] = await send(d, W3, a.id, p.id, p.email, 21 - (i % 20), U.campaigns);
}
// The warm referral path came after the first email, so the referral lock (cold outbound paused) is added now.
await db.from('account_locks').insert({ account_id: H.okapi, lock_type: 'referral', held_by: 'Employee referral (Head of QA)', until: ago(-45), is_synthetic: true });
// Pending cohort of 12 in the Inbox for the campaigns user; one cites the stale proof PV-A4-01.
const cohort = passed.slice(28, 40);
for (const [i, a] of cohort.entries()) {
  const p = await contact(a.id);
  if (!p) continue;
  await makeDraft({ campaignId: W3, accountId: a.id, accountName: a.name, person: p, proofCode: i === 2 ? 'PV-A4-01' : W3_PROOFS[i % 5], cohort: 'US mid-market › OutSystems Exit · wave 3 · step 1', approver: U.campaigns, daysAgo: 0, ownerName });
}

// Replies through the real classifier (rules; no model call).
const REPLIES: [string, string][] = [
  [H.okapi, 'Send the blueprint, then let us talk in January. Our licences renew in March.'],
  [H.quill, 'Sounds good, happy to chat next Tuesday about the migration.'],
  [H.tamarind, 'Interested. Can you send over a short outline of the Sprint Zero?'],
  [sendList[5]?.id, 'Happy to talk, book a call with my assistant.'],
  [sendList[8]?.id, 'Not interested, thanks.'],
  [sendList[11]?.id, 'I am out of the office until 12 January with limited access to email.'],
];
for (const [i, [acc, text]] of REPLIES.entries()) {
  const t = acc && touchByAccount[acc];
  if (!t) continue;
  await processIncoming(db, t, { providerMessageId: `demo-reply-${i}`, from: 'prospect@example.com', receivedAt: ago(2 + i * 2), text }, null);
}
// Meetings and the SQL (DB triggers write kpi.meeting and kpi.qualified_outcome for contacted accounts).
await db.from('activities').insert([
  { account_id: H.okapi, person_id: personId['okapi:champion'], kind: 'meeting', direction: 'out', summary: 'Discovery call booked: VP Engineering, Head of QA', occurred_at: ago(0, -1), author: U.seller, source_ref: 'calendar', is_synthetic: true },
  { account_id: H.tamarind, kind: 'meeting', direction: 'out', summary: 'Intro call with VP Engineering', occurred_at: ago(6), author: U.seller, source_ref: 'calendar', is_synthetic: true },
]);
await db.from('activities').insert([
  { account_id: H.okapi, kind: 'email', direction: 'in', summary: 'Nora replied: "Send the blueprint; renewal is in March"', occurred_at: ago(3), author: 'system', source_ref: 'Gmail thread, QA Lead', is_synthetic: true },
  { account_id: H.okapi, kind: 'referral', direction: 'out', summary: 'Warm intro sent by QA Lead', occurred_at: ago(5), author: 'system', source_ref: 'Referral engine, sent from Gmail', is_synthetic: true },
  { account_id: H.okapi, kind: 'note', direction: 'internal', summary: 'Cold outbound paused: warm path found', occurred_at: ago(7), author: 'system', source_ref: 'Account lock', is_synthetic: true },
  { account_id: H.okapi, kind: 'visit', direction: 'in', summary: 'Two visits to the OutSystems migration page', occurred_at: ago(10), author: 'system', source_ref: 'Visitor intelligence', is_synthetic: true },
  { account_id: H.okapi, kind: 'note', direction: 'internal', summary: '4 OutSystems maintenance roles posted', occurred_at: ago(18), author: 'system', source_ref: 'Signal, job board', is_synthetic: true },
]);

// ---------------------------------------------------------------- AI-First Testing · verticals (contacted earlier in the quarter)
await db.from('campaign_accounts').insert(vertGen.map((a) => ({ campaign_id: VERT, account_id: a.id, status: 'passed', stage_reached: 2, is_synthetic: true })));
await db.from('campaign_accounts').insert({ campaign_id: VERT, account_id: H.bluebell, status: 'passed', stage_reached: 2, is_synthetic: true });
// Verticals: a sequence, research answers, a live signal and a buying committee for each account, so gates can pass.
const vseq = must(await db.from('sequences').insert({ campaign_id: VERT, name: 'Verticals: 4 touches', is_synthetic: true }).select('id').single(), 'vseq');
await db.from('sequence_steps').insert([[1, 'email', 0, 'release-speed signal + testing proof'], [2, 'linkedin_task', 3, 'manual task with suggested note'], [3, 'email', 6, 'share the regression checklist'], [4, 'email', 12, 'break-up note']].map(([o, c, d, t]) => ({ sequence_id: vseq.id, step_order: o, channel: c, day_offset: d, template: t, is_synthetic: true })));
const vAnswers: Record<string, unknown>[] = [];
for (const a of [...vertGen, { id: H.bluebell, domain: heroes.bluebell.domain }]) {
  for (const [key, value, label, conf] of [['release_cadence', pick(['Weekly', 'Every two weeks', 'Monthly']), 'Engineering blog', 80], ['qa_hiring', pick(['Hiring', 'Hiring', 'Not hiring']), 'Careers page', 88], ['quality_pain', pick(['Yes', 'Yes', 'Unknown']), 'App reviews', 78], ['test_tooling', pick(['Selenium', 'Cypress', 'Manual', 'Robot Framework']), 'Job posts', 80], ['regulated_industry', 'true', 'CRM', 90]] as [string, string, string, number][]) {
    vAnswers.push({ account_id: a.id, campaign_id: VERT, question_key: key, value, source_label: label, confidence: conf, quote: `${value} (${label.toLowerCase()})`, source_url: `https://${a.domain}/careers`, status: 'active', retrieved_at: ago(30), expires_at: ago(-60), author: 'agent', cost: { demo: true }, is_synthetic: true });
  }
  await db.from('signals').insert({ account_id: a.id, kind: 'review', summary: pick(['App store reviews mention crashes after the last release', 'Hiring two SDETs for test automation', 'Announced a faster release cadence']), source_url: `https://${a.domain}/careers`, confidence: 80, detected_at: ago(10 + Math.floor(rand() * 40)), expires_at: ago(-20), status: 'active', is_synthetic: true });
  const { data: ppl } = await db.from('people').select('id, committee_role').eq('account_id', a.id);
  const champ = ppl?.find((p) => p.committee_role === 'champion') ?? ppl?.[0];
  const econ = ppl?.find((p) => p.committee_role === 'economic_buyer' && p.id !== champ?.id) ?? ppl?.find((p) => p.id !== champ?.id);
  if (champ) await db.from('people').update({ committee_role: 'champion', email_status: 'verified', status: 'active' }).eq('id', champ.id);
  if (econ) await db.from('people').update({ committee_role: 'economic_buyer', email_status: 'verified', status: 'active' }).eq('id', econ.id);
}
await db.from('research_answers').insert(vAnswers);
const vertTouch: Record<string, string> = {};
const vertSend = [{ id: H.bluebell, name: heroes.bluebell.name }, ...vertGen.slice(0, 57).map((a) => ({ id: a.id, name: a.name }))];
for (const [i, a] of vertSend.entries()) {
  const p = (await contact(a.id)) ?? (await contact(a.id, 'economic_buyer'));
  if (!p?.email) continue;
  const d = await makeDraft({ campaignId: VERT, accountId: a.id, accountName: a.name, person: p, proofCode: ['PV-A3-01', 'PV-A3-03', 'PV-A3-04'][i % 3], cohort: 'AI-First Testing · verticals · step 1', approver: U.campaigns, daysAgo: 55 - (i % 30), ownerName });
  vertTouch[a.id] = await send(d, VERT, a.id, p.id, p.email, 54 - (i % 30), U.campaigns);
}
const VR = ['Interested, can you share how you handle regression for our mobile app?', 'Sounds good, happy to chat after our release.', 'Let us talk in January, after the code freeze.', 'Interested. Send over a case study.', 'Happy to connect next week.'];
for (const [i, a] of vertSend.slice(0, 5).entries()) if (vertTouch[a.id]) await processIncoming(db, vertTouch[a.id], { providerMessageId: `demo-vreply-${i}`, from: 'prospect@example.com', receivedAt: ago(30 + i), text: VR[i] }, null);
await db.from('activities').insert([
  { account_id: H.bluebell, kind: 'meeting', direction: 'out', summary: 'Discovery call with VP Engineering', occurred_at: ago(25), author: U.seller, source_ref: 'calendar', is_synthetic: true },
  { account_id: vertSend[1].id, kind: 'meeting', direction: 'out', summary: 'Intro call', occurred_at: ago(20), author: U.seller, source_ref: 'calendar', is_synthetic: true },
]);
// Five drafts addressed to the manager (the "Waiting on others" tab for the campaigns user).
for (const a of vertGen.slice(57, 62)) {
  const p = (await contact(a.id)) ?? (await contact(a.id, 'economic_buyer'));
  if (p) await makeDraft({ campaignId: VERT, accountId: a.id, accountName: a.name, person: p, proofCode: 'PV-A3-03', cohort: 'AI-First Testing · verticals · CEO sender · step 1', approver: U.manager, daysAgo: 1, ownerName: 'Maya Iyer' });
}

// ---------------------------------------------------------------- partner campaign, credit unions, Europe, Robot Framework (membership and research state)
const rest = loose.slice(70);
const { data: cuPool } = await db.from('accounts').select('id').eq('industry', 'Credit unions').eq('lifecycle', 'Target').limit(40);
await db.from('campaign_accounts').insert((cuPool ?? []).map((a, i) => ({ campaign_id: CU, account_id: a.id, status: i < 31 ? 'passed' : 'queued', stage_reached: i < 31 ? 2 : -1, is_synthetic: true })));
const { data: euPool } = await db.from('accounts').select('id').in('region', ['EU', 'UK']).eq('lifecycle', 'Target').limit(90);
await db.from('campaign_accounts').insert((euPool ?? []).map((a, i) => ({ campaign_id: EU, account_id: a.id, status: i < 18 ? 'passed' : 'queued', stage_reached: i < 18 ? 2 : -1, is_synthetic: true })));
await db.from('campaign_accounts').insert([H.lark, ...rest.slice(0, 21).map((a) => a.id)].map((id) => ({ campaign_id: PA, account_id: id, status: 'passed', stage_reached: 2, is_synthetic: true })));
await db.from('campaign_accounts').insert(rest.slice(21, 56).map((a) => ({ campaign_id: RF, account_id: a.id, status: 'passed', stage_reached: 2, is_synthetic: true })));
for (const [i, a] of rest.slice(0, 4).entries()) {
  const p = (await contact(a.id)) ?? (await contact(a.id, 'economic_buyer'));
  if (!p?.email) continue;
  const d = await makeDraft({ campaignId: PA, accountId: a.id, accountName: a.name, person: p, proofCode: 'PV-A4-03', cohort: 'OutSystems via Partner A · step 1', approver: U.campaigns, daysAgo: 40 - i, ownerName });
  const t = await send(d, PA, a.id, p.id, p.email, 39 - i, U.campaigns);
  if (i < 2) await processIncoming(db, t, { providerMessageId: `demo-preply-${i}`, from: 'prospect@example.com', receivedAt: ago(35 - i), text: i ? 'Sounds good, happy to chat.' : 'Interested, send the blueprint.' }, null);
  if (i === 0) await db.from('activities').insert({ account_id: a.id, kind: 'meeting', direction: 'out', summary: 'Partner-led intro call', occurred_at: ago(30), author: 'system', source_ref: 'Partner A', is_synthetic: true });
}

// ---------------------------------------------------------------- deals this quarter (pipeline by offering and source)
const offers = must(await db.from('offers').select('id, code'), 'offers');
const O = (c: string) => offers.find((o) => o.code === c)!.id;
await db.from('deals').update({ created_at: '2026-04-15T00:00:00Z' }).eq('is_synthetic', true);
// Previous quarter (Q3): $215k created, so this quarter reads "Up $95k vs Q3" as in the design.
const q3acc = must(await db.from('accounts').select('id').eq('lifecycle', 'Open opportunity').eq('source', 'seed').limit(3), 'q3');
await db.from('deals').insert([[90000, 'outbound'], [75000, 'inbound'], [50000, 'referral']].map(([v, s], i) => ({ account_id: q3acc[i % q3acc.length].id, name: `Q3 opportunity ${i + 1}`, offer_id: O(i ? 'A3' : 'A4'), stage: 'Lost', value_usd: v, source: s, owner_user_id: U.seller, is_synthetic: true, created_at: `2026-0${8 + (i % 2)}-10T00:00:00Z` })));
const q = (d: number) => ago(d);
const deals = [
  { account_id: H.okapi, name: 'Sprint Zero, low-code exit', offer_id: O('A4'), stage: 'Qualified meeting', value_usd: 45000, source: 'referral', owner_user_id: U.seller, campaign_id: W3, health: 'good', next_step: 'Discovery call today 11:30. Confirm budget owner and timeline.', bantt: { budget: 'Not yet known', authority: 'CTO signs; VP Eng champion', need: 'Exit OutSystems before renewal', timeline: 'Decide by February', technical: 'Java microservices target' }, created_at: q(2) },
  { account_id: H.bluebell, name: 'AI-first regression pilot', offer_id: O('A3'), stage: 'Scoping', value_usd: 50000, source: 'outbound', owner_user_id: U.seller, campaign_id: VERT, health: 'good', next_step: 'Share scoping doc', bantt: { budget: 'Approved for Q1', authority: 'CFO', need: 'Release bugs in mobile app', timeline: 'Start January', technical: 'Appium + CI' }, created_at: q(22) },
];
must(await db.from('deals').insert(deals.map((d) => ({ ...d, is_synthetic: true }))).select('id'), 'deals');
// Other pipeline this quarter (accounts outside campaigns, so they do not count as campaign outcomes).
const other = must(await db.from('accounts').select('id').eq('lifecycle', 'Open opportunity').eq('source', 'seed').limit(9), 'other');
const OTHER: [string, string, number][] = [['A4', 'outbound', 75000], ['A4', 'inbound', 40000], ['A4', 'partner', 20000], ['A3', 'inbound', 20000], ['A3', 'partner', 15000], ['B3', 'inbound', 25000], ['B3', 'referral', 10000], ['A2', 'inbound', 10000]];
await db.from('deals').insert(OTHER.map(([c, s, v], i) => ({ account_id: other[i % other.length].id, name: `${c === 'A4' ? 'OutSystems exit' : c === 'A3' ? 'Testing pilot' : c === 'B3' ? 'Agent build' : 'New build'} (${s})`, offer_id: O(c), stage: pick(['Qualified meeting', 'Discovery']), value_usd: v, source: s, owner_user_id: U.seller, health: 'good', is_synthetic: true, created_at: q(10 + i * 5) })));

// ---------------------------------------------------------------- spend this month (invented) and gates
const spend: [string, string, number, number][] = [[W3, 'firecrawl', 620, 3.9], [VERT, 'firecrawl', 1450, 0], [CU, 'firecrawl', 140, 0], [EU, 'firecrawl', 60, 0], [RF, 'firecrawl', 210, 0], [W3, 'apollo', 640, 0], [VERT, 'apollo', 540, 0]];
await db.from('spend_ledger').insert(spend.map(([c, p, u, usd]) => ({ campaign_id: p === 'apollo' ? null : c, provider: p, units: u, est_usd: usd, detail: 'MOCK demo spend', at: ago(5), is_synthetic: true })));
await db.from('spend_ledger').insert({ provider: 'gemini', units: 1_850_000, est_usd: 2.35, detail: 'MOCK demo spend', at: ago(4), is_synthetic: true });
await db.from('budgets').update({ limit_units: 5000, hard_cap_units: 5000 }).eq('scope', 'month').eq('provider', 'firecrawl');

for (const id of w3Ids) await runAndSaveGates(db, W3, id, { recipe: recipeW3.recipe, mailboxId: mailbox });
const recipeV = await loadEffectiveRecipe(db, VERT);
for (const a of vertSend.slice(0, 61)) await runAndSaveGates(db, VERT, a.id, { recipe: recipeV.recipe, mailboxId: mailbox });

await db.from('events').insert({ actor: 'cli', kind: 'demo.loaded', data: { wave3_accounts: w3Ids.length } });
console.log(`Demo data loaded: wave 3 ${w3Ids.length} accounts, ${Object.keys(touchByAccount).length} contacted, ${cohort.length} drafts waiting.`);
