import { evaluatePassRule, parseMoneyUsd } from '@/lib/research/pass-rules';
import type { EffectiveRecipe } from '@/lib/research/schema';
import { runStage0, type AccountFacts, type LockFact } from '@/lib/research/stage0';

/**
 * The 7 gates (RESEARCH_ENGINE.md). Pure: all facts are passed in, so evals can run them without a database.
 * Gates run in order; after the first failure the rest are `blocked` with a reason. Nothing is dropped silently.
 */
export type GateResult = { gate: number; name: string; result: 'pass' | 'fail' | 'blocked'; reason: string };

export const GATE_NAMES = ['ICP fit', 'Why now', 'Research complete', 'Buying committee', 'Contactable', 'Draft passes guards', 'Deliverability'] as const;

export type GateFacts = {
  account: AccountFacts;
  locks: LockFact[];
  domainSuppressed: { reason: string } | null;
  recipe: EffectiveRecipe;
  campaignAccount: { status: string; stageReached: number; stopReason: string | null } | null;
  answers: { key: string; value: string | null; sourceUrl: string | null; status: string; reviewed: boolean; confidence: number }[];
  signals: { detectedAt: string; status: string; summary: string }[];
  people: { id: string; committeeRole: string | null; status: string; email: string | null; emailStatus: string; suppressed: boolean }[];
  draft: { exists: boolean; guardFailures: string[] } | null;
  deliverability: { killSwitch: boolean; sentToday: number; dailyCap: number; bounceRate: number; bounceThreshold: number; mailboxActive: boolean };
  now?: Date;
};

const isHttp = (u: string | null) => Boolean(u && /^https?:\/\//.test(u));

export function gate1IcpFit(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  const s0 = runStage0({ account: f.account, locks: f.locks, domainSuppressed: f.domainSuppressed, overrides: f.recipe.overrides, now: f.now });
  if (!s0.pass) return { result: 'fail', reason: s0.reasons.join('; ') };
  const band = f.recipe.overrides.revenue_usd;
  // Revenue must come from a public source. Research answer first, then a public CRM field. Apollo alone never passes.
  const ans = f.answers.find((a) => a.key === 'revenue_public');
  let revenue: number | null = null;
  let source: string | null = null;
  if (ans && ans.value && ans.value !== 'Unknown' && isHttp(ans.sourceUrl)) {
    revenue = parseMoneyUsd(ans.value);
    source = ans.sourceUrl;
  } else if (f.account.revenueSourceKind === 'public' && f.account.revenueUsd) {
    revenue = f.account.revenueUsd;
    source = 'CRM (public source)';
  }
  if (revenue === null) {
    return { result: 'fail', reason: f.account.revenueSourceKind === 'apollo' ? 'Revenue only from Apollo; needs a public source' : 'No public revenue source' };
  }
  if (band) {
    const r = evaluatePassRule({ pass_rule: { min: band.min, max: band.max }, answer_type: 'money_usd', question: 'revenue' }, String(revenue));
    if (!r.pass) return { result: 'fail', reason: `Revenue ${r.reason}` };
  }
  return { result: 'pass', reason: `Fits ICP; revenue from ${source}` };
}

export function gate2WhyNow(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  const now = (f.now ?? new Date()).getTime();
  const maxAge = f.recipe.overrides.signal_max_age_days;
  const live = f.signals.filter((s) => s.status !== 'retired' && now - new Date(s.detectedAt).getTime() < maxAge * 864e5).sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
  if (!live.length) return { result: 'fail', reason: `No live signal under ${maxAge} days; recheck weekly` };
  const days = Math.floor((now - new Date(live[0].detectedAt).getTime()) / 864e5);
  return { result: 'pass', reason: `${live[0].summary} (${days} days ago)` };
}

export function gate3ResearchComplete(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  const ca = f.campaignAccount;
  if (!ca || ca.stageReached < 0 || ca.status === 'queued' || ca.status === 'researching') return { result: 'fail', reason: 'Research not run yet' };
  if (ca.status === 'stopped' || ca.status === 'failed') return { result: 'fail', reason: `Stopped at stage ${ca.stageReached}: ${ca.stopReason ?? 'pass rule failed'}` };
  const required = f.recipe.questions.filter((q) => q.stage >= 1 && q.stage <= 2 && !q.optional);
  const missing = required.filter((q) => !f.answers.some((a) => a.key === q.key));
  if (missing.length) return { result: 'fail', reason: `${missing.length} question${missing.length === 1 ? '' : 's'} not answered: ${missing.map((q) => q.key).join(', ')}` };
  const low = f.answers.filter((a) => a.status === 'draft' && !a.reviewed);
  if (low.length) return { result: 'fail', reason: `${low.length} low-confidence answer${low.length === 1 ? '' : 's'} need review` };
  return { result: 'pass', reason: `${required.length} questions answered` };
}

export function gate4Committee(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  const active = f.people.filter((p) => p.status === 'active');
  const champ = active.some((p) => p.committeeRole === 'champion');
  const econ = active.some((p) => p.committeeRole === 'economic_buyer');
  if (!champ && !econ) return { result: 'fail', reason: 'No champion or economic buyer found' };
  if (!econ) return { result: 'fail', reason: 'No economic buyer found' };
  if (!champ) return { result: 'fail', reason: 'No champion found' };
  return { result: 'pass', reason: 'Champion and economic buyer identified' };
}

/** The contacts a draft goes to: champion first, then economic buyer. */
export function chosenContacts(f: Pick<GateFacts, 'people'>) {
  const active = f.people.filter((p) => p.status === 'active');
  return ['champion', 'economic_buyer'].map((r) => active.find((p) => p.committeeRole === r)).filter(Boolean) as GateFacts['people'];
}

export function gate5Contactable(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  const chosen = chosenContacts(f);
  const ok = chosen.filter((p) => p.email && p.emailStatus === 'verified' && !p.suppressed);
  if (ok.length) return { result: 'pass', reason: `${ok.length} verified work email${ok.length === 1 ? '' : 's'}` };
  if (chosen.some((p) => p.emailStatus === 'catch_all')) return { result: 'fail', reason: 'Catch-all domain held back' };
  if (chosen.some((p) => p.suppressed)) return { result: 'fail', reason: 'Chosen contacts are suppressed' };
  if (chosen.some((p) => !p.email)) return { result: 'fail', reason: 'Email not enriched yet (enrich after research passes)' };
  return { result: 'fail', reason: 'No verified work email' };
}

export function gate6Draft(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  if (!f.draft?.exists) return { result: 'blocked', reason: 'No draft yet' };
  if (f.draft.guardFailures.length) return { result: 'fail', reason: f.draft.guardFailures.join('; ') };
  return { result: 'pass', reason: 'All guards pass' };
}

export function gate7Deliverability(f: GateFacts): Omit<GateResult, 'gate' | 'name'> {
  const d = f.deliverability;
  if (d.killSwitch) return { result: 'fail', reason: 'Kill switch is on' };
  if (!d.mailboxActive) return { result: 'fail', reason: 'Sender mailbox not active' };
  if (d.sentToday >= d.dailyCap) return { result: 'fail', reason: `Daily cap reached (${d.sentToday} of ${d.dailyCap})` };
  if (d.bounceRate > d.bounceThreshold) return { result: 'fail', reason: `Bounce rate ${(d.bounceRate * 100).toFixed(1)}% over ${(d.bounceThreshold * 100).toFixed(1)}%` };
  return { result: 'pass', reason: `${d.dailyCap - d.sentToday} sends left today` };
}

const GATES = [gate1IcpFit, gate2WhyNow, gate3ResearchComplete, gate4Committee, gate5Contactable, gate6Draft, gate7Deliverability];

export function runGates(f: GateFacts): GateResult[] {
  const out: GateResult[] = [];
  let failedAt: number | null = null;
  GATES.forEach((g, i) => {
    const n = i + 1;
    if (failedAt !== null) out.push({ gate: n, name: GATE_NAMES[i], result: 'blocked', reason: `Waiting on gate ${failedAt} (${GATE_NAMES[failedAt - 1]})` });
    else {
      const r = g(f);
      out.push({ gate: n, name: GATE_NAMES[i], ...r });
      if (r.result !== 'pass') failedAt = n;
    }
  });
  return out;
}
