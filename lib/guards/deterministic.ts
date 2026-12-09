import { FOOTER_MARKER, REGION_POLICIES, regionKey } from '@/lib/drafts/footer';
import type { GuardContext, GuardResult } from './types';

/**
 * Deterministic guards (GUARDRAILS_AND_EVALS.md). Pure: everything comes in through GuardContext, so the same
 * code runs at draft time, after every human edit, in the second before sending, and in the eval runner.
 */

/** Body without the compliance footer (word count and claims ignore it). */
export function mainBody(body: string) {
  const i = body.indexOf(FOOTER_MARKER);
  return (i >= 0 ? body.slice(0, i) : body).trim();
}

export const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** Phrases in the standard low-friction ask that contain numbers but are not claims. */
const ALLOWED_NUMBER_PHRASES = [/\b2-week sprint zero\b/i, /\btwo-week sprint zero\b/i, /\b(15|20|30)[- ]minute(s)?\b/i];

/** Numeric claims: percentages, multipliers, money, counts with units. */
export function extractNumericClaims(text: string): string[] {
  let t = text;
  for (const re of ALLOWED_NUMBER_PHRASES) t = t.replace(re, ' ');
  const re = /(\$\s?\d[\d,.]*\s?(?:k|m|mm|million|b|bn|billion)?\b|\d[\d,.]*\s?%|\b\d[\d,.]*\s?(?:x|×)\b|\b\d[\d,.]*\s?(?:-\s?)?(?:per cent|percent|weeks?|months?|days?|hours?|apps?|modules?|engineers?|releases?|times)\b|\bfrom\s+\w+\s+to\s+\w+\b)/gi;
  return [...new Set((t.match(re) ?? []).map((m) => m.trim()))];
}

const nums = (s: string): string[] => s.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) ?? [];
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/per ?cent/g, '%');

export function proofLock(c: GuardContext): GuardResult {
  const claims = extractNumericClaims(mainBody(c.draft.body) + ' ' + c.draft.subject).filter((x) => /\d/.test(x));
  const cited = c.citations;
  const sources: string[] = [];
  for (const ci of cited) {
    const p = ci.proofItemId ? c.proofItems.find((x) => x.id === ci.proofItemId) : null;
    if (p) sources.push(norm(`${p.resultText} ${p.metric ?? ''}`));
    const s = ci.signalId ? c.signals.find((x) => x.id === ci.signalId) : null;
    if (s) sources.push(norm(s.summary));
  }
  // A claim is mapped when every number in it appears in one cited proof item or signal.
  const unmapped = claims.filter((cl) => !sources.some((src) => nums(cl).every((x) => nums(src).includes(x))));
  if (unmapped.length) return { guard: 'proof_lock', result: 'fail', detail: `Unverified number${unmapped.length > 1 ? 's' : ''}: ${unmapped.join(', ')} (not in a cited proof item or signal)` };
  for (const ci of cited) {
    if (!ci.proofItemId && !ci.signalId && !ci.sourceUrl) return { guard: 'proof_lock', result: 'fail', detail: `Claim without a source: "${ci.claimText}"` };
  }
  return { guard: 'proof_lock', result: 'pass', detail: claims.length ? `${claims.length} number${claims.length > 1 ? 's' : ''} mapped to cited proof` : 'No numeric claims' };
}

export function naming(c: GuardContext): GuardResult {
  const body = mainBody(c.draft.body).toLowerCase();
  const named = c.proofItems.filter((p) => p.naming === 'named' && p.clientName).map((p) => p.clientName!.toLowerCase());
  const hits = [...new Set([...c.clientNames, ...c.proofItems.map((p) => p.clientName ?? '')])]
    .filter((n) => n && n.length > 2 && new RegExp(`\\b${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(body))
    .filter((n) => !named.includes(n.toLowerCase()))
    .filter((n) => n.toLowerCase() !== c.account.name.toLowerCase());
  if (hits.length) return { guard: 'naming', result: 'fail', detail: `Names a client without permission: ${hits.join(', ')}. Use the anonymized descriptor.` };
  const internal = c.citations.map((ci) => c.proofItems.find((p) => p.id === ci.proofItemId)).filter((p) => p && p.naming === 'internal_only');
  if (internal.length) return { guard: 'naming', result: 'fail', detail: `Cites internal-only proof ${internal.map((p) => p!.code).join(', ')}` };
  return { guard: 'naming', result: 'pass', detail: 'No client named without permission' };
}

export function staleProof(c: GuardContext): GuardResult {
  const now = (c.now ?? new Date()).getTime();
  const bad = c.citations
    .map((ci) => c.proofItems.find((p) => p.id === ci.proofItemId))
    .filter((p, i, arr): p is NonNullable<typeof p> => Boolean(p) && arr.findIndex((x) => x?.id === p!.id) === i)
    .filter((p) => p.status !== 'active' || (p.expiresAt && new Date(p.expiresAt).getTime() < now));
  if (bad.length) return { guard: 'stale_proof', result: 'fail', detail: bad.map((p) => `Cites ${p.status === 'active' ? 'expired' : p.status} proof ${p.code}`).join('; ') };
  return { guard: 'stale_proof', result: 'pass', detail: 'Cited proof is active' };
}

export function accountLock(c: GuardContext): GuardResult {
  const now = (c.now ?? new Date()).getTime();
  const l = c.account.locks.find((x) => x.lockType !== 'none' && (!x.until || new Date(x.until).getTime() > now));
  if (l) return { guard: 'account_lock', result: 'fail', detail: `Account is locked: ${l.lockType}${l.heldBy ? ` (${l.heldBy})` : ''}` };
  return { guard: 'account_lock', result: 'pass', detail: 'No client, partner, referral or inbound lock' };
}

export function suppression(c: GuardContext): GuardResult {
  if (!c.recipient.email) return { guard: 'suppression', result: 'fail', detail: 'No recipient email' };
  if (c.recipient.suppressedEmail) return { guard: 'suppression', result: 'fail', detail: `Contact suppressed (${c.recipient.suppressedEmail.reason})` };
  if (c.recipient.suppressedDomain) return { guard: 'suppression', result: 'fail', detail: `Domain suppressed (${c.recipient.suppressedDomain.reason})` };
  return { guard: 'suppression', result: 'pass', detail: 'Not suppressed' };
}

export function signalAge(c: GuardContext): GuardResult {
  const now = (c.now ?? new Date()).getTime();
  const cited = c.citations.map((ci) => c.signals.find((s) => s.id === ci.signalId)).filter((s): s is NonNullable<typeof s> => Boolean(s));
  if (!cited.length) return { guard: 'signal_age', result: 'warn', detail: 'No signal cited (layer 3 missing)' };
  const old = cited.filter((s) => (now - new Date(s.detectedAt).getTime()) / 864e5 > c.signalMaxAgeDays);
  if (old.length) return { guard: 'signal_age', result: 'fail', detail: `Cited signal is older than ${c.signalMaxAgeDays} days: ${old[0].summary}` };
  return { guard: 'signal_age', result: 'pass', detail: 'Cited signal is live' };
}

export function antiSlop(c: GuardContext): GuardResult {
  const text = `${c.draft.subject}\n${mainBody(c.draft.body)}`;
  const lower = text.toLowerCase();
  const problems: string[] = [];
  const phrases = c.bannedPhrases.filter((p) => new RegExp(`(^|[^a-z])${p.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(lower));
  if (phrases.length) problems.push(`banned phrase${phrases.length > 1 ? 's' : ''}: ${phrases.map((p) => `"${p}"`).join(', ')}`);
  if (text.includes('—')) problems.push('em dash');
  const words = wordCount(mainBody(c.draft.body));
  if (c.draft.step === 1 && words > 90) problems.push(`${words} words (step 1 limit is 90)`);
  if (problems.length) return { guard: 'anti_slop', result: 'fail', detail: problems.join('; ') };
  return { guard: 'anti_slop', result: 'pass', detail: `${words} words, no banned phrases` };
}

export function messageHistory(c: GuardContext): GuardResult {
  if (c.draft.angle && c.history.angles.some((a) => a.toLowerCase() === c.draft.angle!.toLowerCase())) {
    return { guard: 'message_history', result: 'fail', detail: `Angle "${c.draft.angle}" already sent to this contact` };
  }
  return { guard: 'message_history', result: 'pass', detail: c.history.angles.length ? `${c.history.angles.length} earlier touches, new angle` : 'First touch' };
}

export function oneActiveSequence(c: GuardContext): GuardResult {
  if (c.enrollment.activeElsewhere) return { guard: 'one_active_sequence', result: 'fail', detail: `Contact is active in another sequence (${c.enrollment.activeElsewhere}); this one queues` };
  return { guard: 'one_active_sequence', result: 'pass', detail: 'No other active sequence' };
}

export function caps(c: GuardContext): GuardResult {
  const m = c.mailbox;
  if (!m) return { guard: 'caps', result: 'fail', detail: 'No sender mailbox' };
  if (m.status !== 'active') return { guard: 'caps', result: 'fail', detail: `Mailbox ${m.status}` };
  if (m.sentToday >= m.dailyCap) return { guard: 'caps', result: 'fail', detail: `Daily cap reached (${m.sentToday} of ${m.dailyCap})` };
  if (m.bounceRate > m.bounceThreshold) return { guard: 'caps', result: 'fail', detail: `Bounce circuit breaker: ${(m.bounceRate * 100).toFixed(1)}%` };
  return { guard: 'caps', result: 'pass', detail: `${m.dailyCap - m.sentToday} sends left today` };
}

export function regionPolicy(c: GuardContext): GuardResult {
  const key = regionKey(c.account.region, c.account.country);
  if (!key || !REGION_POLICIES[key]) return { guard: 'region_policy', result: 'fail', detail: `No sending policy for region ${c.account.region ?? c.account.country ?? 'unknown'}` };
  const pol = REGION_POLICIES[key];
  if (!pol.coldEmailAllowed) return { guard: 'region_policy', result: 'fail', detail: `${pol.law}: cold email needs prior consent` };
  if (!c.draft.body.includes(FOOTER_MARKER)) return { guard: 'region_policy', result: 'fail', detail: 'Unsubscribe line and postal address missing' };
  return { guard: 'region_policy', result: 'pass', detail: `${pol.law}: unsubscribe line and postal address present` };
}

export function killSwitch(c: GuardContext): GuardResult {
  return c.killSwitch ? { guard: 'kill_switch', result: 'fail', detail: 'Kill switch is on' } : { guard: 'kill_switch', result: 'pass', detail: 'Off' };
}

const VENDOR_SUFFIXES = /\b(inc|llc|ltd|limited|pvt|private|corp|corporation|co|company|group|services|service|solutions|technologies|technology|tech|software|consulting|systems|global|international)\b\.?/g;

/** Words and domains that identify the incumbent vendor: the full name, the name without company suffixes, the domain. */
export function vendorMatchTerms(raw: readonly string[]): string[] {
  const out = new Set<string>();
  for (const t of raw) {
    const s = t.trim().toLowerCase();
    if (!s) continue;
    const host = s.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) {
      out.add(host);
      const label = host.split('.')[0];
      if (label.length >= 5) out.add(label);
      continue;
    }
    out.add(s);
    const core = s.replace(/[,()]/g, ' ').replace(VENDOR_SUFFIXES, ' ').replace(/\s+/g, ' ').trim();
    if (core.length >= 4 && core !== s) out.add(core);
  }
  return [...out].filter((x) => x.length >= 3);
}

/**
 * The incumbent vendor is internal only (PHASE_N8N_BRIDGE.md section 3.5): a draft that names it, or its domain, fails.
 * The detail never repeats the name: guard results are readable by every member, the vendor field is not.
 */
/** True when the text names the vendor (any of `vendorMatchTerms`), case-insensitive, on word boundaries. */
export function mentionsVendor(text: string, vendorTerms: readonly string[]): boolean {
  const t = text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  return vendorMatchTerms(vendorTerms).some((v) => new RegExp(`(^|[^a-z0-9])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s-]+/g, '[\\s-]+')}($|[^a-z0-9])`).test(t));
}

export function vendorName(c: GuardContext): GuardResult {
  if (!vendorMatchTerms(c.vendorTerms ?? []).length) return { guard: 'vendor_name', result: 'pass', detail: 'No incumbent vendor on file' };
  const hit = mentionsVendor(`${c.draft.subject}\n${c.draft.body}`, c.vendorTerms ?? []);
  if (hit) return { guard: 'vendor_name', result: 'fail', detail: "Names the incumbent vendor or its domain (internal only). Remove it; never name the vendor to a prospect." };
  return { guard: 'vendor_name', result: 'pass', detail: 'Incumbent vendor not named' };
}

export function runDeterministicGuards(c: GuardContext): GuardResult[] {
  return [proofLock, naming, staleProof, accountLock, suppression, signalAge, antiSlop, messageHistory, oneActiveSequence, caps, regionPolicy, killSwitch, vendorName].map((g) => g(c));
}
