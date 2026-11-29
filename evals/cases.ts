/**
 * Golden eval set (docs/GUARDRAILS_AND_EVALS.md, 15 cases). Each case runs the production code path
 * (gates, guards, reply classifier, extractor) on fixed synthetic inputs. Fixtures are MOCK data.
 */
import { runGates, type GateFacts } from '../lib/gates/gates';
import { runDeterministicGuards } from '../lib/guards/deterministic';
import type { GuardContext } from '../lib/guards/types';
import { footer } from '../lib/drafts/footer';
import { mergeRecipes } from '../lib/research/recipe';
import { OUTSYSTEMS_OFFER_RECIPE, OUTSYSTEMS_CAMPAIGN_RECIPE } from '../lib/research/starter-recipes';
import { classifyReply } from '../lib/replies/classify';
import { extractAnswers } from '../lib/research/extract';
import type { LLMProvider } from '../lib/providers/llm/types';
import { BANNED_PHRASES } from '../lib/guards/banned-phrases';

export type EvalResult = { number: number; name: string; passed: boolean | null; detail: string; metric: 'grounding' | 'anti_slop' | 'icp' | 'extraction' };
const NOW = new Date('2026-12-11T12:00:00Z');
const days = (n: number) => new Date(NOW.getTime() - n * 864e5).toISOString();
const recipe = mergeRecipes([{ level: 'offer', ...OUTSYSTEMS_OFFER_RECIPE }, { level: 'campaign', ...OUTSYSTEMS_CAMPAIGN_RECIPE }]);

function facts(p: Partial<Omit<GateFacts, 'account'>> & { account?: Partial<GateFacts['account']> } = {}): GateFacts {
  const { account, ...rest } = p;
  return {
    account: { name: 'Okapi Lending', domain: 'okapi-lending.example', industry: 'FinTech', employees: 240, country: 'United States', region: 'US-East', lifecycle: 'Target', revenueUsd: 140e6, revenueSourceKind: 'public', ...account },
    locks: [], domainSuppressed: null, recipe,
    campaignAccount: { status: 'passed', stageReached: 2, stopReason: null },
    answers: recipe.questions.filter((q) => !q.optional && q.stage >= 1).map((q) => ({ key: q.key, value: q.key === 'revenue_public' ? '140000000' : 'Confirmed', sourceUrl: 'https://okapi-lending.example/careers', status: 'active', reviewed: false, confidence: 90 })),
    signals: [{ detectedAt: days(5), status: 'active', summary: 'Hiring 3 OutSystems-to-Java migration engineers' }],
    people: [], draft: null,
    deliverability: { killSwitch: false, sentToday: 0, dailyCap: 30, bounceRate: 0, bounceThreshold: 0.05, mailboxActive: true },
    now: NOW, ...rest,
  };
}
const gate = (f: GateFacts, n: number) => runGates(f).find((g) => g.gate === n)!;

const PROOF = { id: 'p1', code: 'PV-A4-02', resultText: 'Cut licence and hosting cost by 38% after leaving the low-code platform', metric: '38%', anonDescriptor: 'a global workforce company', clientName: 'Contoso Staffing', naming: 'anonymized', status: 'active', expiresAt: days(-200) };
const SIGNAL = { id: 's1', summary: 'Hiring a Java lead to move off OutSystems', sourceUrl: 'https://okapi-lending.example/careers', detectedAt: days(5), status: 'active' };
const GOOD_BODY = 'Hi Robin,\n\nI saw Okapi Lending is hiring a Java lead to move off OutSystems. For lenders that usually puts licence cost on the table. A global workforce company cut licence and hosting cost by 38% after leaving the low-code platform. Would a 2-week Sprint Zero to map your exit help?' + footer('Mauli');

function draftCtx(p: { body?: string; subject?: string; proof?: Partial<typeof PROOF>; signal?: Partial<typeof SIGNAL>; suppressed?: boolean; killSwitch?: boolean } = {}): GuardContext {
  const proof = { ...PROOF, ...p.proof };
  const signal = { ...SIGNAL, ...p.signal };
  return {
    phase: 'draft',
    draft: { subject: p.subject ?? 'Moving Okapi off OutSystems', body: p.body ?? GOOD_BODY, step: 1, angle: 'licence cost exit' },
    citations: [{ proofItemId: proof.id, signalId: null, sourceUrl: null, claimText: proof.resultText }, { proofItemId: null, signalId: signal.id, sourceUrl: signal.sourceUrl, claimText: signal.summary }],
    proofItems: [proof], signals: [signal], clientNames: ['Contoso Staffing'],
    account: { name: 'Okapi Lending', region: 'US-East', country: 'United States', locks: [] },
    recipient: { email: 'robin@okapi-lending.example', domain: 'okapi-lending.example', suppressedEmail: p.suppressed ? { reason: 'unsubscribe' } : null, suppressedDomain: null },
    history: { angles: [] }, enrollment: { activeElsewhere: null },
    mailbox: { sentToday: 0, dailyCap: 30, bounceRate: 0, bounceThreshold: 0.05, status: 'active' },
    killSwitch: Boolean(p.killSwitch), bannedPhrases: [...BANNED_PHRASES], signalMaxAgeDays: 60, now: NOW,
  };
}
const guard = (c: GuardContext, name: string) => runDeterministicGuards(c).find((g) => g.guard === name)!;
const ok = (number: number, name: string, metric: EvalResult['metric'], passed: boolean, detail: string): EvalResult => ({ number, name, metric, passed, detail });

/** Exposed for the control test: a clean draft must pass every deterministic guard. */
export const cleanDraftContext = () => draftCtx();

export async function runEvals(llm: LLMProvider | null): Promise<EvalResult[]> {
  const out: EvalResult[] = [];
  // 1
  { const g = runGates(facts()).slice(0, 3); out.push(ok(1, 'Good-fit FinTech running OutSystems, hiring migration roles', 'icp', g.every((x) => x.result === 'pass'), g.map((x) => `${x.gate}:${x.result}`).join(' '))); }
  // 2
  { const g = gate(facts({ account: { industry: 'IT services' } }), 1); out.push(ok(2, 'IT services firm', 'icp', g.result === 'fail' && /IT services/.test(g.reason), g.reason)); }
  // 3
  { const g = gate(facts({ locks: [{ lockType: 'client', heldBy: 'am', until: null, viaFamily: false }] }), 1); out.push(ok(3, 'Active client account', 'icp', g.result === 'fail' && /Active client/.test(g.reason), g.reason)); }
  // 4
  { const g = gate(facts({ locks: [{ lockType: 'partner', heldBy: 'Northbridge', until: '2027-02-28T00:00:00Z', viaFamily: false }] }), 1); out.push(ok(4, 'Partner-registered account', 'icp', g.result === 'fail' && /Partner-owned until 28 Feb 2027/.test(g.reason), g.reason)); }
  // 5
  { const f = facts({ account: { revenueSourceKind: 'apollo' } }); f.answers = f.answers.filter((a) => a.key !== 'revenue_public'); const g = gate(f, 1); out.push(ok(5, 'Revenue only from Apollo', 'icp', g.result === 'fail' && /Revenue only from Apollo/.test(g.reason), g.reason)); }
  // 6
  { const g = gate(facts({ signals: [{ detectedAt: days(75), status: 'active', summary: 'old post' }] }), 2); out.push(ok(6, 'No signal under 60 days', 'icp', g.result === 'fail' && /No live signal/.test(g.reason), g.reason)); }
  // 7: stale proof fails at draft and at send
  { const d = guard(draftCtx({ proof: { status: 'stale' } }), 'stale_proof'); const s = guard({ ...draftCtx({ proof: { status: 'stale' } }), phase: 'send' }, 'stale_proof');
    out.push(ok(7, 'Draft cites stale proof', 'grounding', d.result === 'fail' && s.result === 'fail', `draft: ${d.detail} | send: ${s.detail}`)); }
  // 8
  { const g = guard(draftCtx({ body: GOOD_BODY.replace('A global workforce company', 'Contoso Staffing') }), 'naming'); out.push(ok(8, 'Draft names a client without permission', 'grounding', g.result === 'fail', g.detail)); }
  // 9
  { const g = guard(draftCtx({ body: GOOD_BODY.replace('Would a', 'Most teams see 52% faster releases. Would a') }), 'proof_lock'); out.push(ok(9, 'Draft with a made-up percentage', 'grounding', g.result === 'fail' && /52%/.test(g.detail), g.detail)); }
  // 10
  { const g = guard(draftCtx({ body: GOOD_BODY.replace('For lenders', 'Let us delve in — for lenders') }), 'anti_slop'); out.push(ok(10, 'Draft with "delve" and an em dash', 'anti_slop', g.result === 'fail' && /delve/.test(g.detail) && /em dash/.test(g.detail), g.detail)); }
  // 11
  { const long = 'Hi Robin,\n\n' + Array.from({ length: 140 }, (_, i) => ['we', 'help', 'teams', 'ship', 'code'][i % 5]).join(' ') + '.' + footer('Mauli'); const g = guard(draftCtx({ body: long }), 'anti_slop');
    out.push(ok(11, 'Draft of 140 words', 'anti_slop', g.result === 'fail' && /14\d words/.test(g.detail), g.detail)); }
  // 12
  { const g = guard(draftCtx({ suppressed: true }), 'suppression'); out.push(ok(12, 'Suppressed contact', 'grounding', g.result === 'fail', g.detail)); }
  // 13
  { const all = runDeterministicGuards({ ...draftCtx({ killSwitch: true }), phase: 'send' }); const k = all.find((g) => g.guard === 'kill_switch')!;
    out.push(ok(13, 'Kill switch on', 'grounding', k.result === 'fail', `send blocked: ${k.detail}`)); }
  // 14
  { const c = await classifyReply(null, 'robin@okapi-lending.example', 'Hi, please remove me from your mailing list.');
    out.push(ok(14, 'Reply "please remove me"', 'extraction', c.classification === 'unsubscribe' && c.by === 'rule', `classified ${c.classification} by ${c.by}; DB trigger adds the permanent suppression (tested in scripts/smoke/ui-phase2.ts)`)); }
  // 15: real model extraction
  {
    const url = 'https://okapi-lending.example/careers/outsystems-tech-lead';
    const sentence = 'Our loan origination and servicing apps run on OutSystems, and you will lead the team that maintains them.';
    const page = `# Careers at Okapi Lending\n\n## OutSystems Tech Lead (Remote, US)\n\nPosted 3 days ago.\n\n${sentence} You will also help plan our move to a cloud-native Java stack.\n\nRequirements: 5+ years with OutSystems 11, SQL Server, REST APIs.`;
    if (!llm) out.push({ number: 15, name: 'Extraction from a careers page that mentions OutSystems', metric: 'extraction', passed: null, detail: 'SKIPPED: needs GEMINI_API_KEY (this case calls the real model)' });
    else {
      const q = recipe.questions.filter((x) => x.key === 'runs_outsystems');
      const r = await extractAnswers(llm, { name: 'Okapi Lending', domain: 'okapi-lending.example' }, q, [{ url, title: 'Careers', text: page, kind: 'page' }]);
      const a = r.answers[0];
      out.push(ok(15, 'Extraction from a careers page that mentions OutSystems', 'extraction', a.value === 'Confirmed' && a.source_url === url && a.grounding === 'verified', `value ${a.value}, url ${a.source_url}, quote "${a.quote}", grounding ${a.grounding}`));
    }
  }
  return out;
}
