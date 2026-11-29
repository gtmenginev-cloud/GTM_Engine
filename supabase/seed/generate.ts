/**
 * MOCK: synthetic seed generator. docs/DATA_MODEL.md "Synthetic seed data (MOCK)".
 *
 * Deterministic: a fixed seed drives every random choice, so `npm run db:seed:generate` always writes the
 * same supabase/seed.sql. Every row is is_synthetic = true. Every company is fictional and uses the reserved
 * `.example` TLD, so no generated domain can belong to a real company. Proof items use anonymized descriptors only.
 *
 * Usage: npx tsx supabase/seed/generate.ts > supabase/seed.sql
 */
import { OFFERS } from '../../lib/config/offers';
import {
  AI_TESTING_CU_SUBCAMPAIGN_RECIPE,
  AI_TESTING_OFFER_RECIPE,
  OUTSYSTEMS_CAMPAIGN_RECIPE,
  OUTSYSTEMS_OFFER_RECIPE,
} from '../../lib/research/starter-recipes';
import { BANNED_PHRASES } from '../../lib/guards/banned-phrases';

// ---------------------------------------------------------------- deterministic RNG
const SEED = 20261211;
function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(SEED);
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
const chance = (p: number) => rand() < p;
const uuid = () => {
  const h = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  h[12] = '4';
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join('');
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
};

// Fixed reference date so seed output is stable. Relative ages are computed from it in SQL with now().
const daysAgo = (d: number) => `now() - interval '${d} days'`;
const daysAhead = (d: number) => `now() + interval '${d} days'`;

// ---------------------------------------------------------------- SQL helpers
type Val = string | number | boolean | null | { raw: string } | string[];
const raw = (s: string) => ({ raw: s });
function lit(v: Val): string {
  if (v === null) return 'null';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return v.length ? `array[${v.map((x) => lit(x)).join(',')}]::text[]` : `'{}'::text[]`;
  if (typeof v === 'object') return v.raw;
  return `'${v.replace(/'/g, "''")}'`;
}
const json = (o: unknown) => raw(`'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`);
const out: string[] = [];
function insert(table: string, rows: Record<string, Val>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    out.push(
      `insert into public.${table} (${cols.join(', ')}) values\n` +
        chunk.map((r) => `  (${cols.map((c) => lit(r[c] ?? null)).join(', ')})`).join(',\n') +
        ';',
    );
  }
}

// ---------------------------------------------------------------- vocab (all fictional; whimsical prefixes so generated names read as demo names)
const PREFIX = ['Nutmeg', 'Bluet', 'Inkwell', 'Sorrel', 'Cedarbrook', 'Heron', 'Saffron', 'Lumen', 'Granite', 'Maplewisp', 'Alder', 'Bramble', 'Copperleaf', 'Dapple', 'Ember', 'Fennel', 'Juniper', 'Kettle', 'Lakeshore', 'Moonbeam', 'Oakmoss', 'Puffin', 'Quill', 'Riverbend', 'Sable', 'Tidepool', 'Umber', 'Vista', 'Willowby', 'Zephyr', 'Prairiedog', 'Canyonlark', 'Aspenleaf', 'Brindle', 'Clover', 'Evergreen', 'Ferro', 'Gossamer', 'Hazel', 'Otter'];
const CORE = { FinTech: ['Lending', 'Pay', 'Ledger', 'Capital', 'Wallet', 'Credit'], PropTech: ['Homes', 'Lease', 'Realty', 'Spaces', 'Property'], Logistics: ['Freight', 'Fleet', 'Haul', 'Routes', 'Cargo'], Healthcare: ['Health', 'Care', 'Clinic', 'Med', 'Therapeutics'], SaaS: ['Cloud', 'Labs', 'Software', 'Stack', 'Works'], 'Credit unions': ['Federal Credit Union', 'Community Credit Union', 'Members Credit Union'], Retail: ['Goods', 'Market', 'Outfitters', 'Supply', 'Retail'], 'IT services': ['Consulting', 'Tech Services', 'Infotech', 'Solutions'] } as const;
type Industry = keyof typeof CORE;
const ICP_INDUSTRIES: Industry[] = ['FinTech', 'PropTech', 'Logistics', 'Healthcare', 'SaaS', 'Credit unions', 'Retail'];
const US_REGIONS = ['US-East', 'US-West', 'US-Central', 'US-South'];
const OTHER = [{ region: 'UK', country: 'United Kingdom' }, { region: 'EU', country: 'Germany' }, { region: 'APAC', country: 'Australia' }, { region: 'Canada', country: 'Canada' }];
const FIRST = ['Avery', 'Jordan', 'Morgan', 'Riley', 'Casey', 'Taylor', 'Quinn', 'Reese', 'Rowan', 'Skyler', 'Dana', 'Elliot', 'Harper', 'Jamie', 'Kendall', 'Logan', 'Parker', 'Sage', 'Drew', 'Emerson', 'Finley', 'Hayden', 'Kai', 'Lane', 'Marlow', 'Noel', 'Oakley', 'Peyton', 'Remy', 'Shawn'];
const LAST = ['Abbott', 'Brennan', 'Castillo', 'Dalton', 'Ellison', 'Foster', 'Garner', 'Hale', 'Ingram', 'Jensen', 'Keller', 'Lowell', 'Mercer', 'Nash', 'Ortega', 'Pruitt', 'Quinlan', 'Ramsey', 'Sutton', 'Thorne', 'Underwood', 'Vance', 'Whitaker', 'Yates', 'Zamora', 'Okafor', 'Nakamura', 'Patel', 'Lindqvist', 'Moreau'];
const TITLES: { title: string; seniority: string; role: string | null }[] = [
  { title: 'Chief Technology Officer', seniority: 'c_suite', role: 'champion' },
  { title: 'Chief Information Officer', seniority: 'c_suite', role: 'economic_buyer' },
  { title: 'Chief Financial Officer', seniority: 'c_suite', role: 'economic_buyer' },
  { title: 'VP Engineering', seniority: 'vp', role: 'champion' },
  { title: 'Director of Engineering', seniority: 'director', role: 'technical_buyer' },
  { title: 'Head of IT', seniority: 'head', role: 'technical_buyer' },
  { title: 'Head of QA', seniority: 'head', role: 'influencer' },
  { title: 'Engineering Manager', seniority: 'manager', role: 'influencer' },
  { title: 'Senior OutSystems Developer', seniority: 'senior', role: 'user' },
];
const TECH_POOL = ['AWS', 'Azure', 'Salesforce', 'React', 'Java', '.NET', 'Kubernetes', 'Selenium', 'Cypress', 'Jira', 'Snowflake', 'Stripe', 'Twilio', 'HubSpot'];

// ---------------------------------------------------------------- Brain
out.push('-- MOCK: generated by supabase/seed/generate.ts (fixed seed ' + SEED + '). Do not edit by hand.');
out.push('begin;');

const offerIds: Record<string, string> = {};
insert('offers', OFFERS.map((o) => {
  offerIds[o.code] = uuid();
  return { id: offerIds[o.code], code: o.code, name: o.name, family: o.family, buyer_trigger: o.buyer_trigger, active: true, is_synthetic: true };
}));

// Proof items: anonymized descriptors only. One stale (PV-A4-01) and one conflicted (PV-A3-02) to exercise guards.
type Proof = { code: string; offer: string; result_text: string; metric: string; baseline: string; anon: string; naming: string; status: string; expires: number | null; verifiedAgo: number };
const proofs: Proof[] = [
  { code: 'PV-A4-01', offer: 'A4', result_text: 'Moved 42 OutSystems apps to a cloud-native stack in 7 months', metric: '42 apps in 7 months', baseline: '18-month vendor estimate', anon: 'a US specialty lender', naming: 'anonymized', status: 'stale', expires: -20, verifiedAgo: 400 },
  { code: 'PV-A4-02', offer: 'A4', result_text: 'Cut licence and hosting cost by 38% after leaving the low-code platform', metric: '38%', baseline: 'annual platform spend', anon: 'a global workforce company', naming: 'anonymized', status: 'active', expires: 200, verifiedAgo: 60 },
  { code: 'PV-A4-03', offer: 'A4', result_text: 'Shipped the first migrated module to production in 6 weeks', metric: '6 weeks', baseline: 'first module', anon: 'a mid-market logistics operator', naming: 'anonymized', status: 'active', expires: 300, verifiedAgo: 30 },
  { code: 'PV-A4-04', offer: 'A4', result_text: 'Release frequency went from monthly to weekly after the migration', metric: 'monthly to weekly', baseline: 'release cadence', anon: 'a property management platform', naming: 'anonymized', status: 'active', expires: 250, verifiedAgo: 45 },
  { code: 'PV-A3-01', offer: 'A3', result_text: 'Regression suite time fell from 3 days to 4 hours with AI-assisted test generation', metric: '3 days to 4 hours', baseline: 'regression cycle', anon: 'a digital banking provider', naming: 'anonymized', status: 'active', expires: 220, verifiedAgo: 50 },
  { code: 'PV-A3-02', offer: 'A3', result_text: 'Escaped defects dropped 61% in two quarters', metric: '61%', baseline: 'escaped defects per release', anon: 'a credit union service organisation', naming: 'anonymized', status: 'conflicted', expires: 180, verifiedAgo: 90 },
  { code: 'PV-A3-03', offer: 'A3', result_text: 'Automated test coverage rose from 22% to 78% of critical flows', metric: '22% to 78%', baseline: 'critical flow coverage', anon: 'a healthcare scheduling company', naming: 'anonymized', status: 'active', expires: 260, verifiedAgo: 20 },
  { code: 'PV-A1-01', offer: 'A1', result_text: 'Ran the full product engineering team for 4 years with 99.9% uptime', metric: '99.9%', baseline: 'uptime SLA', anon: 'a SaaS analytics company', naming: 'anonymized', status: 'active', expires: 300, verifiedAgo: 40 },
  { code: 'PV-A2-01', offer: 'A2', result_text: 'Launched a new customer portal in 11 weeks', metric: '11 weeks', baseline: 'launch', anon: 'a retail brand', naming: 'anonymized', status: 'active', expires: 300, verifiedAgo: 40 },
  { code: 'PV-B1-01', offer: 'B1', result_text: 'Found 9 AI use cases and ranked 3 for a first quarter build', metric: '9 use cases', baseline: 'assessment', anon: 'a regional insurer', naming: 'anonymized', status: 'active', expires: 300, verifiedAgo: 40 },
  { code: 'PV-A4-05', offer: 'A4', result_text: 'Recovered specs for 120 low-code modules before any rewrite', metric: '120 modules', baseline: 'undocumented estate', anon: 'a healthcare claims processor', naming: 'anonymized', status: 'active', expires: 240, verifiedAgo: 25 },
  { code: 'PV-A4-06', offer: 'A4', result_text: 'Zero data-parity defects at cutover across 400+ apps', metric: '400+ apps', baseline: 'cutover defects', anon: 'a global workforce company', naming: 'anonymized', status: 'active', expires: 260, verifiedAgo: 30 },
  { code: 'PV-A3-04', offer: 'A3', result_text: 'Release cadence moved from monthly to twice a week after test automation', metric: 'monthly to twice a week', baseline: 'release cadence', anon: 'a property management platform', naming: 'anonymized', status: 'active', expires: 220, verifiedAgo: 35 },
  { code: 'PV-A3-05', offer: 'A3', result_text: 'Replaced a 9-hour Robot Framework suite with a 40-minute AI-maintained one', metric: '9 hours to 40 minutes', baseline: 'suite runtime', anon: 'a payments processor', naming: 'anonymized', status: 'active', expires: 200, verifiedAgo: 45 },
  { code: 'PV-A1-02', offer: 'A1', result_text: 'Took over a legacy platform team and cut incident volume by 45%', metric: '45%', baseline: 'monthly incidents', anon: 'a logistics marketplace', naming: 'anonymized', status: 'active', expires: 280, verifiedAgo: 50 },
  { code: 'PV-A2-02', offer: 'A2', result_text: 'Shipped an MVP to 3 pilot customers in 8 weeks', metric: '8 weeks', baseline: 'MVP launch', anon: 'a climate analytics startup', naming: 'anonymized', status: 'active', expires: 300, verifiedAgo: 20 },
  { code: 'PV-B1-02', offer: 'B1', result_text: 'Readiness assessment cut a 40-idea AI backlog to 4 funded pilots', metric: '40 to 4', baseline: 'AI backlog', anon: 'a regional bank', naming: 'anonymized', status: 'active', expires: 300, verifiedAgo: 15 },
  { code: 'PV-B3-01', offer: 'B3', result_text: 'An invoice agent cleared 70% of exceptions without a human', metric: '70%', baseline: 'invoice exceptions', anon: 'a freight brokerage', naming: 'internal_only', status: 'active', expires: 300, verifiedAgo: 40 },
];
const proofIds: Record<string, string> = {};
insert('proof_items', proofs.map((p) => {
  proofIds[p.code] = uuid();
  return {
    id: proofIds[p.code], code: p.code, offer_id: offerIds[p.offer], result_text: p.result_text, metric: p.metric, baseline: p.baseline,
    anon_descriptor: p.anon, client_name: null, naming: p.naming,
    source_url: `https://proof.indexnine.example/${p.code.toLowerCase()}`, confidence: 90,
    verified_at: raw(daysAgo(p.verifiedAgo)), expires_at: p.expires === null ? null : raw(p.expires < 0 ? daysAgo(-p.expires) : daysAhead(p.expires)),
    status: p.status, is_synthetic: true,
  };
}));

insert('voice_profiles', [{ id: uuid(), owner: 'brand', rules: json({ max_words_step1: 90, plain_text: true, no_em_dash: true, tone: 'direct, specific, warm; no hype' }), banned_phrases: [...BANNED_PHRASES], is_synthetic: true }]);

insert('icp_segments', [
  { id: uuid(), offer_id: offerIds.A4, name: 'US mid-market on OutSystems', rules: json(OUTSYSTEMS_OFFER_RECIPE.overrides), is_synthetic: true },
  { id: uuid(), offer_id: offerIds.A3, name: 'Regulated US software teams', rules: json(AI_TESTING_OFFER_RECIPE.overrides), is_synthetic: true },
]);

insert('personas', [
  { id: uuid(), name: 'CTO', pains: json(['Platform limits block the roadmap', 'Licence cost grows every renewal']), offer_ids: raw(`array['${offerIds.A4}','${offerIds.A3}']::uuid[]`), is_synthetic: true },
  { id: uuid(), name: 'VP Engineering', pains: json(['Releases slowed by manual regression', 'Hard to hire low-code talent']), offer_ids: raw(`array['${offerIds.A4}','${offerIds.A3}']::uuid[]`), is_synthetic: true },
  { id: uuid(), name: 'Head of IT', pains: json(['Too many vendor platforms', 'Audit findings on legacy apps']), offer_ids: raw(`array['${offerIds.A4}']::uuid[]`), is_synthetic: true },
  { id: uuid(), name: 'CFO', pains: json(['Platform renewal cost', 'Unclear ROI of IT spend']), offer_ids: raw(`array['${offerIds.A4}']::uuid[]`), is_synthetic: true },
]);

insert('competitors', [
  { id: uuid(), name: 'Rivet Digital (fictional)', domain: 'rivetdigital.example', notes: 'Low-code consultancy; proposes re-platforming on another low-code tool.', battlecard: json({ win: 'We exit to code you own', lose: 'They are cheaper per hour' }), is_synthetic: true },
  { id: uuid(), name: 'QualiForge (fictional)', domain: 'qualiforge.example', notes: 'Offshore manual QA vendor.', battlecard: json({ win: 'AI-first automation, not headcount', lose: 'Lower day rates' }), is_synthetic: true },
]);

const partnerId = uuid();
insert('partners', [{ id: partnerId, name: 'Northbridge Channel Partners (fictional)', contacts: json([{ name: 'Partner desk', email: 'desk@northbridge.example' }]), is_synthetic: true }]);

// ---------------------------------------------------------------- mailbox, campaigns, recipes
const mailboxId = uuid();
insert('mailboxes', [{ id: mailboxId, address: 'demo-sender@indexnine.example', provider: 'gmail', daily_cap: 30, bounce_threshold: 0.05, status: 'active', credentials_ref: 'TEST_SENDER_MAILBOX', is_synthetic: true }]);

const camp = {
  a4: uuid(), a4w3: uuid(), a4w1: uuid(), a4w2: uuid(), a4eu: uuid(), a4p: uuid(), a3: uuid(), a3cu: uuid(), a3rf: uuid(),
};
const W3_BRIEF = 'Help companies on OutSystems get off it before licence renewal. ICP: confirmed or likely OutSystems users, 50 to 500 employees, $50M to $500M revenue, US first. Exclude IT services firms, competitors, government, NGOs. Personas: CTO, VP Engineering, Head of IT, CFO.';
insert('campaigns', [
  { id: camp.a4, offer_id: offerIds.A4, parent_campaign_id: null, name: 'US mid-market', region: 'US', sender_mailbox_id: mailboxId, status: 'active', credit_budget: 400, channels: 'Email, LinkedIn', brief: 'Mid-market US companies running OutSystems with signs of wanting out: platform limits, licence cost, new technology leadership.', is_synthetic: true },
  { id: camp.a4w1, offer_id: offerIds.A4, parent_campaign_id: camp.a4, name: 'Wave 1 (baseline)', region: 'US', sender_mailbox_id: mailboxId, status: 'done', credit_budget: 0, channels: 'Email', brief: 'Past wave, researched by hand. Baseline for KPI 4.', is_synthetic: true },
  { id: camp.a4w2, offer_id: offerIds.A4, parent_campaign_id: camp.a4, name: 'Wave 2 (baseline)', region: 'US', sender_mailbox_id: mailboxId, status: 'done', credit_budget: 0, channels: 'Email', brief: 'Past wave, researched by hand. Baseline for KPI 4.', is_synthetic: true },
  { id: camp.a4w3, offer_id: offerIds.A4, parent_campaign_id: camp.a4, name: 'OutSystems Exit · wave 3', region: 'US', sender_mailbox_id: mailboxId, status: 'active', credit_budget: 1000, channels: 'Email, LinkedIn', brief: W3_BRIEF, is_synthetic: true },
  { id: camp.a4eu, offer_id: offerIds.A4, parent_campaign_id: camp.a4, name: 'OutSystems Exit · Europe', region: 'EU', sender_mailbox_id: mailboxId, status: 'draft', credit_budget: 300, channels: 'Email', brief: 'European mid-market OutSystems estates; GDPR legitimate-interest wording.', is_synthetic: true },
  { id: camp.a4p, offer_id: offerIds.A4, parent_campaign_id: camp.a4, name: 'OutSystems via Partner A', region: 'US', sender_mailbox_id: mailboxId, status: 'active', credit_budget: 0, channels: 'Partner', brief: 'Joint motion with a fictional channel partner; partner registers deals.', is_synthetic: true },
  { id: camp.a3, offer_id: offerIds.A3, parent_campaign_id: null, name: 'AI-First Testing · verticals', region: 'US', sender_mailbox_id: mailboxId, status: 'active', credit_budget: 2000, channels: 'Email, LinkedIn', brief: 'Regulated US software teams shipping faster than they can test.', is_synthetic: true },
  { id: camp.a3cu, offer_id: offerIds.A3, parent_campaign_id: camp.a3, name: 'AI-First Testing · credit unions', region: 'US', sender_mailbox_id: mailboxId, status: 'review', credit_budget: 200, channels: 'Email', brief: 'Credit unions with digital banking apps and visible quality pain.', is_synthetic: true },
  { id: camp.a3rf, offer_id: offerIds.A3, parent_campaign_id: null, name: 'Robot Framework displacement', region: 'US', sender_mailbox_id: mailboxId, status: 'paused', credit_budget: 300, channels: 'Email', brief: 'Teams on Robot Framework with slow regression suites.', is_synthetic: true },
]);

insert('research_recipes', [
  { id: uuid(), level: 'offer', ref_id: offerIds.A4, questions: json(OUTSYSTEMS_OFFER_RECIPE.questions), overrides: json(OUTSYSTEMS_OFFER_RECIPE.overrides), is_synthetic: true },
  { id: uuid(), level: 'campaign', ref_id: camp.a4, questions: json(OUTSYSTEMS_CAMPAIGN_RECIPE.questions), overrides: json(OUTSYSTEMS_CAMPAIGN_RECIPE.overrides), is_synthetic: true },
  { id: uuid(), level: 'subcampaign', ref_id: camp.a4w3, questions: json([]), overrides: json({}), is_synthetic: true },
  { id: uuid(), level: 'subcampaign', ref_id: camp.a4eu, questions: json([]), overrides: json({ regions: ['EU', 'UK'] }), is_synthetic: true },
  { id: uuid(), level: 'subcampaign', ref_id: camp.a4p, questions: json([]), overrides: json({}), is_synthetic: true },
  { id: uuid(), level: 'offer', ref_id: offerIds.A3, questions: json(AI_TESTING_OFFER_RECIPE.questions), overrides: json(AI_TESTING_OFFER_RECIPE.overrides), is_synthetic: true },
  { id: uuid(), level: 'campaign', ref_id: camp.a3, questions: json([]), overrides: json({}), is_synthetic: true },
  { id: uuid(), level: 'subcampaign', ref_id: camp.a3cu, questions: json(AI_TESTING_CU_SUBCAMPAIGN_RECIPE.questions), overrides: json(AI_TESTING_CU_SUBCAMPAIGN_RECIPE.overrides), is_synthetic: true },
  { id: uuid(), level: 'campaign', ref_id: camp.a3rf, questions: json([]), overrides: json({}), is_synthetic: true },
]);

const seqId = uuid();
insert('sequences', [{ id: seqId, campaign_id: camp.a4w3, name: 'Wave 3: 5 touches', is_synthetic: true }]);
insert('sequence_steps', [
  { id: uuid(), sequence_id: seqId, step_order: 1, channel: 'email', day_offset: 0, template: 'signal + proof + Sprint Zero ask, under 90 words', is_synthetic: true },
  { id: uuid(), sequence_id: seqId, step_order: 2, channel: 'linkedin_task', day_offset: 2, template: 'manual task with suggested note', is_synthetic: true },
  { id: uuid(), sequence_id: seqId, step_order: 3, channel: 'email', day_offset: 5, template: 'share the low-code exit blueprint', is_synthetic: true },
  { id: uuid(), sequence_id: seqId, step_order: 4, channel: 'linkedin_task', day_offset: 9, template: 'comment on their latest post', is_synthetic: true },
  { id: uuid(), sequence_id: seqId, step_order: 5, channel: 'email', day_offset: 14, template: 'break-up note, offer the ROI calculator', is_synthetic: true },
]);

// ---------------------------------------------------------------- accounts
type Acc = { id: string; name: string; domain: string; industry: Industry; employees: number; region: string; country: string; revenue: number | null; revKind: 'public' | 'apollo' | null; tech: string[]; lifecycle: string; tier: string; antiIcp: boolean };
const accounts: Acc[] = [];
const usedDomains = new Set<string>();
function makeName(ind: Industry) {
  for (;;) {
    const name = `${pick(PREFIX)} ${pick(CORE[ind])}`;
    const domain = name.toLowerCase().replace(/[^a-z0-9]+/g, '') + '.example';
    if (!usedDomains.has(domain)) { usedDomains.add(domain); return { name, domain }; }
  }
}
const N_ACCOUNTS = 300;
for (let i = 0; i < N_ACCOUNTS; i++) {
  const antiIcp = i % 10 === 0; // 10% anti-ICP
  const tooSmall = antiIcp && i % 20 === 0;
  const industry: Industry = antiIcp && !tooSmall ? 'IT services' : pick(ICP_INDUSTRIES);
  const { name, domain } = makeName(industry);
  const us = chance(0.82);
  const loc = us ? { region: pick(US_REGIONS), country: 'United States' } : pick(OTHER);
  const employees = tooSmall ? int(8, 40) : int(50, 1000);
  const revenue = Math.round((employees * int(90, 520) * 1000) / 1_000_000) * 1_000_000;
  const revKind = chance(0.7) ? 'public' : chance(0.6) ? 'apollo' : null;
  const tech = Array.from(new Set([pick(TECH_POOL), pick(TECH_POOL), pick(TECH_POOL)]));
  if (chance(0.35) && !antiIcp) tech.push('OutSystems');
  accounts.push({ id: uuid(), name, domain, industry, employees, region: loc.region, country: loc.country, revenue: revKind ? revenue : null, revKind, tech, lifecycle: antiIcp ? 'Excluded' : 'Target', tier: pick(['1', '2', '2', '3', '3']), antiIcp });
}

// Clients (25), past clients (6), partner locks (4), referral locks (3), competitor (1), a subsidiary family.
const pool = accounts.filter((a) => !a.antiIcp);
const clients = pool.slice(0, 25);
const pastClients = pool.slice(25, 31);
const partnerLocked = pool.slice(31, 35);
const referralLocked = pool.slice(35, 38);
clients.forEach((a) => (a.lifecycle = 'Current client'));
pastClients.forEach((a) => (a.lifecycle = 'Past client'));
partnerLocked.forEach((a) => (a.lifecycle = 'Partner'));
pool[38].lifecycle = 'Competitor';
const engaged = pool.slice(39, 49);
engaged.forEach((a) => (a.lifecycle = 'Engaged'));
const openOpp = pool.slice(49, 57);
openOpp.forEach((a) => (a.lifecycle = 'Open opportunity'));

insert('accounts', accounts.map((a) => ({
  id: a.id, name: a.name, domain: a.domain, parent_account_id: null, industry: a.industry, employees: a.employees, region: a.region, country: a.country,
  revenue_usd: a.revenue, revenue_source_url: a.revKind === 'public' ? `https://www.${a.domain}/about/investors` : null, revenue_source_kind: a.revKind,
  technologies: a.tech, lifecycle: a.lifecycle, tier: a.tier, source: 'seed', is_synthetic: true,
})));
// Subsidiary: locks apply to the family (GUARDRAILS edge case).
const parent = clients[0];
const sub = { id: uuid(), name: `${parent.name} Labs`, domain: parent.domain.replace('.example', 'labs.example') };
insert('accounts', [{ id: sub.id, name: sub.name, domain: sub.domain, parent_account_id: parent.id, industry: parent.industry, employees: 60, region: parent.region, country: parent.country, revenue_usd: null, revenue_source_url: null, revenue_source_kind: null, technologies: ['OutSystems', 'Azure'], lifecycle: 'Target', tier: '2', source: 'seed', is_synthetic: true }]);

insert('account_locks', [
  ...clients.map((a) => ({ id: uuid(), account_id: a.id, lock_type: 'client', held_by: 'account-management', until: null, is_synthetic: true })),
  ...partnerLocked.map((a) => ({ id: uuid(), account_id: a.id, lock_type: 'partner', held_by: 'Northbridge Channel Partners (fictional)', until: raw(`'2027-02-28'::timestamptz`), is_synthetic: true })),
  ...referralLocked.map((a) => ({ id: uuid(), account_id: a.id, lock_type: 'referral', held_by: 'referral-desk', until: raw(daysAhead(45)), is_synthetic: true })),
]);

// MOCK: billing. Clients billed for the last 12 months; past clients' billing stopped 3 to 8 months ago.
const billing: Record<string, Val>[] = [];
const month = (m: number) => raw(`(date_trunc('month', now()) - interval '${m} months')::date`);
clients.forEach((a) => { const amt = int(18, 140) * 1000; for (let m = 1; m <= 12; m++) billing.push({ id: uuid(), account_id: a.id, period: month(m), amount: amt, status: 'paid', is_synthetic: true }); });
pastClients.forEach((a) => { const amt = int(15, 90) * 1000; const stop = int(3, 8); for (let m = stop; m <= stop + 10; m++) billing.push({ id: uuid(), account_id: a.id, period: month(m), amount: amt, status: 'paid', is_synthetic: true }); });
insert('billing_records', billing);

// ---------------------------------------------------------------- people
type Person = { id: string; account: Acc; full_name: string; email: string; title: string; committee_role: string | null; email_status: string; status: string };
const people: Person[] = [];
for (const a of accounts) {
  const n = int(3, 6);
  const catchAllDomain = chance(0.08);
  const titles = [...TITLES].sort(() => rand() - 0.5).slice(0, n);
  for (const t of titles) {
    const f = pick(FIRST), l = pick(LAST);
    const bounced = chance(0.04);
    people.push({
      id: uuid(), account: a, full_name: `${f} ${l}`, email: `${f}.${l}@${a.domain}`.toLowerCase(), title: t.title, committee_role: t.role,
      email_status: catchAllDomain ? 'catch_all' : bounced ? 'invalid' : chance(0.85) ? 'verified' : 'unknown',
      status: bounced ? 'bounced' : 'active',
    });
  }
}
insert('people', people.map((p) => ({
  id: p.id, account_id: p.account.id, full_name: p.full_name, title: p.title, seniority: TITLES.find((t) => t.title === p.title)!.seniority, email: p.email,
  email_status: p.email_status, committee_role: p.committee_role, status: p.status, apollo_id: null, enriched_at: raw(daysAgo(int(5, 200))), is_synthetic: true,
})));

// ---------------------------------------------------------------- signals
const SIGNAL_TEMPLATES = [
  { kind: 'job_post', s: (a: Acc) => `Hiring a Senior Java Engineer to modernise internal platforms at ${a.name}`, path: 'careers' },
  { kind: 'job_post', s: (a: Acc) => `Open role: .NET cloud migration lead (${a.name})`, path: 'careers/cloud-migration-lead' },
  { kind: 'new_leader', s: (a: Acc) => `${a.name} named a new Chief Technology Officer`, path: 'news/new-cto' },
  { kind: 'funding', s: (a: Acc) => `${a.name} announced a growth funding round`, path: 'press/funding' },
  { kind: 'news', s: (a: Acc) => `${a.name} announced a move to a cloud-native platform`, path: 'press/cloud' },
  { kind: 'review', s: (a: Acc) => `App store reviews for ${a.name} mention crashes after the last release`, path: 'reviews' },
];
const signals: Record<string, Val>[] = [];
for (const a of accounts) {
  if (!chance(0.6)) continue;
  for (let k = int(1, 2); k > 0; k--) {
    const t = pick(SIGNAL_TEMPLATES);
    const age = int(2, 140);
    signals.push({ id: uuid(), account_id: a.id, kind: t.kind, summary: t.s(a), source_url: `https://www.${a.domain}/${t.path}`, confidence: int(60, 95), detected_at: raw(daysAgo(age)), expires_at: raw(age > 60 ? daysAgo(age - 60) : daysAhead(60 - age)), status: age > 60 ? 'stale' : 'active', is_synthetic: true });
  }
}
insert('signals', signals);

// ---------------------------------------------------------------- deals (owners are assigned by scripts/dev-users.sql locally)
const deals: Record<string, Val>[] = [];
clients.slice(0, 12).forEach((a) => deals.push({ id: uuid(), account_id: a.id, name: `${a.name}: managed engineering renewal`, offer_id: offerIds.A1, stage: 'Won', value_usd: int(120, 600) * 1000, source: pick(['referral', 'outbound', 'inbound']), bantt: json({ budget: 'yes', authority: 'CTO', need: 'capacity', timeline: 'Q1', technical: 'fit' }), next_step: 'Quarterly review', health: 'good', is_synthetic: true }));
const STAGES = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation'];
openOpp.forEach((a, i) => deals.push({ id: uuid(), account_id: a.id, name: `${a.name}: ${i % 2 ? 'OutSystems exit' : 'AI-first testing pilot'}`, offer_id: i % 2 ? offerIds.A4 : offerIds.A3, stage: STAGES[i % STAGES.length], value_usd: int(40, 300) * 1000, source: pick(['outbound', 'inbound', 'referral', 'partner']), campaign_id: null, bantt: json(i % STAGES.length >= 2 ? { budget: 'confirmed', authority: 'VP Engineering', need: 'release speed', timeline: 'this quarter', technical: 'fit' } : {}), next_step: pick(['Send Sprint Zero outline', 'Book discovery call', 'Share scoping doc', 'Chase proposal feedback']), health: pick(['good', 'at_risk', 'stalled']), is_synthetic: true }));
pastClients.slice(0, 3).forEach((a) => deals.push({ id: uuid(), account_id: a.id, name: `${a.name}: phase 2`, offer_id: offerIds.A2, stage: 'Lost', value_usd: int(50, 200) * 1000, source: 'referral', bantt: json({}), next_step: null, health: null, is_synthetic: true }));
insert('deals', deals.map((d) => ({ campaign_id: null, ...d })));

// ---------------------------------------------------------------- activities
const KINDS = ['email', 'meeting', 'call', 'note', 'visit'] as const;
const activities: Record<string, Val>[] = [];
for (const a of [...clients, ...engaged, ...openOpp]) {
  for (let k = int(2, 5); k > 0; k--) {
    const kind = pick(KINDS);
    activities.push({ id: uuid(), account_id: a.id, person_id: null, kind, direction: kind === 'note' ? 'internal' : pick(['in', 'out']), summary: { email: 'Email thread about next quarter priorities', meeting: 'Call: reviewed roadmap and current platform limits', call: 'Short call with the CTO; asked for a migration estimate', note: 'Account note: renewal window is in the spring', visit: 'Visited the pricing page twice this week (company level)' }[kind], occurred_at: raw(daysAgo(int(1, 120))), source_ref: 'seed', author: 'system', is_synthetic: true });
  }
}
insert('activities', activities);

// ---------------------------------------------------------------- suppressions
const sup = people.filter((p) => p.status === 'bounced').slice(0, 10);
insert('suppressions', [
  ...sup.map((p) => ({ id: uuid(), email: p.email, domain: null, reason: 'bounce', until: null, is_synthetic: true })),
  { id: uuid(), email: people[5].email, domain: null, reason: 'unsubscribe', until: null, is_synthetic: true },
  { id: uuid(), email: people[9].email, domain: null, reason: 'not_interested', until: raw(daysAhead(150)), is_synthetic: true },
  { id: uuid(), email: null, domain: pool[60].domain, reason: 'dnc', until: null, is_synthetic: true },
]);

insert('referrals', referralLocked.map((a, i) => ({ id: uuid(), account_id: a.id, person_id: null, referrer_type: ['current_client', 'past_client_champion', 'investor_advisor'][i], referrer_ref: 'synthetic', status: ['Ask sent', 'Accepted', 'Intro made'][i], sourced_or_influenced: 'sourced', is_synthetic: true })));

// Wave 3 membership, research, gates, drafts and sends are created by scripts/demo/load.ts through the real code paths.

// ---------------------------------------------------------------- KPI baseline from past waves (events)
// Wave 1: 290 contacts, 0 replies. Wave 2: 84 contacts, 2 replies (PRODUCT.md "The problem").
const ev: Record<string, Val>[] = [];
const wave = (campaignId: string, signalsN: number, icp: number, contacted: number, engagedN: number, meetings: number, qualified: number, ago: number) => {
  const add = (kind: string, n: number) => { for (let i = 0; i < n; i++) ev.push({ id: uuid(), actor: 'system', kind, ref_table: 'campaigns', ref_id: campaignId, data: json({ campaign_id: campaignId, baseline: true }), at: raw(daysAgo(ago - Math.floor(i / 20))), is_synthetic: true }); };
  add('kpi.signal', signalsN); add('kpi.icp_qualified', icp); add('kpi.contacted', contacted); add('kpi.engaged', engagedN); add('kpi.meeting', meetings); add('kpi.qualified_outcome', qualified);
};
wave(camp.a4w1, 0, 290, 290, 0, 0, 0, 200);
wave(camp.a4w2, 0, 84, 84, 2, 1, 0, 110);
insert('events', ev);

// ---------------------------------------------------------------- budgets, autonomy
insert('budgets', [
  { id: uuid(), scope: 'month', provider: 'firecrawl', campaign_id: null, limit_units: 1000, hard_cap_units: 1000 },
  { id: uuid(), scope: 'month', provider: 'apollo', campaign_id: null, limit_units: 3000, hard_cap_units: 3000 },
  { id: uuid(), scope: 'month', provider: 'gemini', campaign_id: null, limit_units: 10, hard_cap_units: 12 },
  { id: uuid(), scope: 'campaign', provider: 'firecrawl', campaign_id: camp.a4w3, limit_units: 1000, hard_cap_units: 1000 },
  { id: uuid(), scope: 'campaign', provider: 'apollo', campaign_id: camp.a4w3, limit_units: 100, hard_cap_units: 100 },
]);
insert('autonomy_settings', [
  { id: uuid(), action: 'research.run', level: 'L3', approver_rule: null, daily_cap: null },
  { id: uuid(), action: 'signals.scan', level: 'L3', approver_rule: null, daily_cap: null },
  { id: uuid(), action: 'preread.build', level: 'L3', approver_rule: null, daily_cap: null },
  { id: uuid(), action: 'apollo.enrich', level: 'L2', approver_rule: null, daily_cap: 50 },
  { id: uuid(), action: 'crm.update_fields', level: 'L2', approver_rule: null, daily_cap: null },
  { id: uuid(), action: 'outbound.email', level: 'L1', approver_rule: 'named_sender_or_delegate', daily_cap: 30 },
  { id: uuid(), action: 'content.post', level: 'L1', approver_rule: 'named_author', daily_cap: null },
  { id: uuid(), action: 'referral.ask', level: 'L1', approver_rule: 'named_referrer_owner', daily_cap: null },
  { id: uuid(), action: 'pricing.terms', level: 'L0', approver_rule: 'manager', daily_cap: null },
]);

out.push('commit;');
process.stdout.write(out.join('\n\n') + '\n');
process.stderr.write(`seed: ${accounts.length + 1} accounts, ${people.length} people, ${signals.length} signals, ${deals.length} deals, ${billing.length} billing rows\n`);
