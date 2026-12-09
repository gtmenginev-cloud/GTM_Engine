/** Research worker pure logic (PHASE_CLAUDE_RESEARCH.md section 4): scrub, lint, contact filter, prompts, brief. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { queueAccount, researchConfig } from '../../lib/integrations/n8n/contract';
import { buildBrief, cleanSources, filterContacts, LIMITS } from '../../scripts/n8n/research/brief';
import { configPattern, lintSequence } from '../../scripts/n8n/research/lint';
import { criticPrompt, proofLineFor, researchPrompt, variantQuestion, writerPrompt, type ContactContext } from '../../scripts/n8n/research/prompts';
import { researchOutput, type DraftOutput } from '../../scripts/n8n/research/schemas';
import { SCRUB_REPLACEMENT, makeScrub, scrubDeep } from '../../scripts/n8n/research/scrub';

const fixture = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'fixtures', 'research-queue.example.json'), 'utf8'));
const config = researchConfig.parse(fixture.config);
const account = queueAccount.parse(fixture.accounts[0]);
const VENDOR = /probe offshore|probeoffshore/i;

test('scrub: name, domain, URL, domain label and name without suffix all become "an outside partner"', () => {
  const scrub = makeScrub(['Probe Offshore Services Inc.', 'probeoffshore.example']);
  const out = scrub('Probe Offshore Services Inc. runs it (see https://www.probeoffshore.example/case). PROBE OFFSHORE builds it; probeoffshore staff; probe-offshore services.');
  assert.doesNotMatch(out, VENDOR);
  assert.equal(out.split(SCRUB_REPLACEMENT).length - 1, 5);
  assert.equal(scrub('Probeoffshorex and reprobe offshore stay'), 'Probeoffshorex and reprobe offshore stay', 'only whole words');
  assert.deepEqual(scrubDeep({ a: ['Probe Offshore Services'], n: 3, b: { c: 'x probeoffshore.example' } }, scrub), { a: [SCRUB_REPLACEMENT], n: 3, b: { c: `x ${SCRUB_REPLACEMENT}` } });
  assert.equal(makeScrub([])('Probe Offshore Services'), 'Probe Offshore Services', 'no terms, no change');
  assert.equal(makeScrub(['Probe Offshore Data Services LLC'])('Probe Offshore Data Services and Probe Offshore Data'), `${SCRUB_REPLACEMENT} and ${SCRUB_REPLACEMENT}`);
});

test('prompts: no vendor term reaches any system or user prompt, even when it sits in config, facts, research or a draft', () => {
  const scrub = makeScrub(account.vendorTerms);
  const dirty = { ...config, briefSystem: `${config.briefSystem} Never mention Probe Offshore Services.`, draftSystem: `${config.draftSystem} (probeoffshore.example)` };
  const rp = researchPrompt(account, dirty, 3, scrub);
  assert.match(account.whatVendorRuns, VENDOR, 'the fixture does carry the vendor');
  const ctx: ContactContext = {
    account, firstName: 'Avery', leaderTitle: 'Chief Financial Officer', proofLine: config.proofLines.cost, variantQuestion: 'Q?',
    research: { platformName: 'the dealer portal by Probe Offshore Services', platformDescription: '', platformUsers: '', inHouseEngineering: '', companyNews: '', sources: [] },
    contact: { apolloId: 'fixture-apollo-101', roleType: 'CFO', roleAngle: 'cost', hook: 'probeoffshore.example case study', hookSource: '', hookIsPersonal: false },
  };
  const draft = { email1: { subject: 's', body: 'Probe Offshore Services' }, email2: { subject: 's', body: 'b' }, email3: { subject: 's', body: 'b' }, linkedin1: 'l', linkedin2: 'l', draftBasis: '' };
  for (const p of [rp, writerPrompt(ctx, dirty, scrub), criticPrompt(ctx, dirty, draft, ['email 1 names the outside partner'], scrub)]) {
    assert.doesNotMatch(p.system, VENDOR);
    assert.doesNotMatch(p.prompt, VENDOR);
  }
  // research prompt carries the facts, the leaders by apolloId, the role types and the contact cap
  assert.match(rp.system, /^You research one company/);
  for (const s of ['Fixture Freight Co', 'fixture-freight.example', 'apolloId fixture-apollo-104: Casey D., Chief Executive Officer', 'CEO, CFO, CTO, COO', 'up to 3 of the leaders']) assert.ok(rp.prompt.includes(s), s);
  const wp = writerPrompt(ctx, config, scrub);
  assert.equal(wp.system, config.draftSystem);
  for (const s of [config.proofLines.cost, 'Variant question (put it in email 1 exactly as written): Q?', 'email 1 at most 90 words', '"circle back"', 'Avery']) assert.ok(wp.prompt.includes(s), s);
  assert.ok(criticPrompt(ctx, config, draft, ['email 1 is 120 words (max 90)'], scrub).prompt.includes('- email 1 is 120 words (max 90)'));
});

test('variant question fills {platform}; proof line follows the role', () => {
  assert.equal(variantQuestion(config, 'A', 'the dealer portal'), 'Is the dealer portal costing more each year to keep running than it did to build?');
  assert.equal(variantQuestion(config, 'B', 'the app'), 'How long does a change to the app take to reach users today?');
  assert.equal(proofLineFor(config, 'cfo'), config.proofLines.cost);
  assert.equal(proofLineFor(config, 'COO'), config.proofLines.handover);
  assert.throws(() => proofLineFor(config, 'CMO'), /no proof line/);
});

test('contacts: only apolloIds from leaders, no duplicates, at most 3 (or maxContacts if lower)', () => {
  const c = (apolloId: string) => ({ apolloId, roleType: 'CEO', roleAngle: 'a', hook: 'h', hookSource: '', hookIsPersonal: false });
  const picked = filterContacts([c('made-up-id'), c('fixture-apollo-104'), c('fixture-apollo-104'), c('fixture-apollo-101'), c('fixture-apollo-102'), c('fixture-apollo-103')], account.leaders, 5);
  assert.deepEqual(picked.map((x) => x.apolloId), ['fixture-apollo-104', 'fixture-apollo-101', 'fixture-apollo-102']);
  assert.equal(filterContacts(picked, account.leaders, 1).length, 1);
  assert.equal(filterContacts([c('made-up-id')], account.leaders, 3).length, 0);
  // role types outside the config are refused by the research schema
  const schema = researchOutput(Object.keys(config.proofByRole));
  const base = { platformName: 'p', platformDescription: '', platformUsers: '', inHouseEngineering: '', companyNews: '', sources: [] };
  assert.equal(schema.safeParse({ ...base, contacts: [{ ...c('x'), roleType: 'cfo' }] }).success, true);
  assert.equal(schema.safeParse({ ...base, contacts: [{ ...c('x'), roleType: 'CMO' }] }).success, false);
});

const proof = config.proofLines.cost;
const question = variantQuestion(config, 'A', 'the dealer portal');
const good = (): DraftOutput => ({
  email1: { subject: 'The dealer portal', body: `Hi Avery,\n\n${question}\n\n${proof}\n\nWorth a 20-minute call next week?\n\nMauli` },
  email2: { subject: 'Re: the dealer portal', body: 'Following up with one idea on keeping the portal moving for less.' },
  email3: { subject: 'Last note', body: 'If timing is off, a $1,000 delivery audit gives an honest keep, renegotiate or switch answer.' },
  linkedin1: 'Hi Avery, I work with logistics teams on their customer platforms. Happy to connect.',
  linkedin2: 'Thanks for connecting. Open to a short call on the dealer portal?',
  draftBasis: 'Cost angle for a CFO.',
});
const ctx = { config, proofLine: proof, variantQuestion: question, vendorTerms: account.vendorTerms };

test('lint: a clean sequence passes', () => {
  assert.deepEqual(lintSequence(good(), ctx), []);
});

test('lint: every rule is caught, and no issue quotes the vendor', () => {
  const long = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
  const s = good();
  s.email1.body = `${long(95)} Visit fixture-freight.example or https://x.example/a. **bold**`;
  s.email2.body = `${long(151)} <b>hi</b>`;
  s.email3.body = `I hope this finds you well. We noticed that your vendor is poor quality. Probe Offshore Services.`;
  s.linkedin1 = 'x'.repeat(301);
  s.linkedin2 = `${long(61)} [link](https://x.example)`;
  s.email3.subject = 'Let us circle back';
  const issues = lintSequence(s, ctx);
  const has = (re: RegExp) => assert.ok(issues.some((i) => re.test(i)), `${re} in ${JSON.stringify(issues)}`);
  has(/^email 1 is 1\d\d words \(max 90\)$/);
  has(/^email 2 is 1\d\d words \(max 150\)$/);
  has(/^LinkedIn 1 is 301 characters \(max 300\)$/);
  has(/^LinkedIn 2 is 6\d words \(max 60\)$/);
  has(/^email 1 has a link or web address/);
  has(/^email 1 does not contain the proof line exactly$/);
  has(/^email 1 does not contain the variant question exactly$/);
  has(/^email 1 is not plain text/);
  has(/^email 2 is not plain text/);
  has(/^LinkedIn 2 is not plain text/);
  has(/^email 3 names the outside partner$/);
  has(/^email 3 uses the banned phrase "I hope this finds you well"$/);
  has(/^email 3 subject uses the banned phrase "circle back"$/);
  has(/^email 3 says how we found them$/);
  has(/^email 3 criticises the current setup$/);
  for (const i of issues) assert.doesNotMatch(i, VENDOR);
});

test('lint: web address check ignores e.g., U.S. and prices; a bare domain, www. or an email address count', () => {
  const at = (body: string) => lintSequence({ ...good(), email1: { subject: 's', body: `${body} ${question} ${proof}` } }, ctx).filter((i) => /web address/.test(i));
  assert.equal(at('e.g. the U.S. team, $1.5M, v2.0, 3.5x.').length, 0);
  for (const b of ['see acme.com', 'www.acme', 'mail me at a.b@acme.io', 'http://x']) assert.equal(at(b).length, 1, b);
  // links are allowed in emails 2 and 3 (only email 1 forbids them)
  assert.deepEqual(lintSequence({ ...good(), email2: { subject: 's', body: 'see acme.com' } }, ctx), []);
});

test('lint: config patterns that do not compile are matched as plain text', () => {
  assert.equal(configPattern(''), null);
  assert.ok(configPattern('(unclosed')!.test('an (unclosed bracket'));
});

test('brief: sections, contacts with angle and hook, sources; clipped to the sync limit', () => {
  const r = { platformName: 'the dealer portal', platformDescription: 'Dealers order parts', platformUsers: 'dealers', inHouseEngineering: 'small IT team', companyNews: '' };
  const contacts = [{ apolloId: 'fixture-apollo-101', roleType: 'CFO', roleAngle: 'Owns the vendor budget.', hook: 'Opened a new depot.', hookSource: 'https://fixture-freight.example/news', hookIsPersonal: false }];
  const brief = buildBrief(account, r, contacts, ['https://fixture-freight.example/about']);
  for (const s of ['## Fixture Freight Co: research brief', '**Platform:** the dealer portal. Dealers order parts', '**Users:** dealers', '**In-house engineering:** small IT team', '**Recent news:** not found', '- **Avery S.**, Chief Financial Officer (CFO). Angle: Owns the vendor budget. Hook: Opened a new depot. ([source](https://fixture-freight.example/news))', '### Sources\n- https://fixture-freight.example/about']) assert.ok(brief.includes(s), s);
  const many = Array.from({ length: 400 }, (_, i) => `https://fixture-freight.example/${'p'.repeat(40)}${i}`);
  assert.ok(buildBrief(account, { ...r, companyNews: 'n'.repeat(9000) }, contacts, many).length <= LIMITS.brief);
  assert.deepEqual(cleanSources(['ftp://x.example', 'not a url', 'https://a.example/x', 'https://a.example/x', ...many]).length, 30);
});
