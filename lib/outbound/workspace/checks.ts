import { antiSlop, killSwitch, mainBody, naming, proofLock, runDeterministicGuards, staleProof, suppression, wordCount } from '@/lib/guards/deterministic';
import { GUARD_LABEL, type GuardContext, type GuardResult } from '@/lib/guards/types';
import type { DraftFacts } from '@/lib/providers/approvals/types';

/**
 * Rules checks for a draft. First emails use the platform's own deterministic guards unchanged. Replies use the subset from
 * docs/phases/PHASE_OUTBOUND_APPROVAL.md section 3.6, plus four reply checks that exist only here until that plan is built.
 * Pure: runs on the server for the first view and again for every edit.
 */
export type DraftCheck = { key: string; label: string; result: 'pass' | 'fail' | 'warn'; detail: string };

export const REPLY_WORD_LIMIT = 200;
const GAP = /\[confirm:[^\]]*\]/gi;
const COMMITMENT = /\$\s?\d|\b(discount|we guarantee|we promise|day rate|standard contract)\b/i;

const label = (r: GuardResult): DraftCheck => ({ key: r.guard, label: GUARD_LABEL[r.guard], result: r.result, detail: r.detail });

export function openGaps(text: string): string[] {
  return text.match(GAP) ?? [];
}

function gapCheck(subject: string, body: string): DraftCheck {
  const gaps = openGaps(`${subject}\n${body}`);
  return { key: 'open_gaps', label: 'No open gaps', result: gaps.length ? 'fail' : 'pass', detail: gaps.length ? `Fill in or remove: ${gaps.join(', ')}` : 'Nothing left to confirm' };
}

export function checkDraft(facts: DraftFacts, draft: { subject: string; body: string; recipient: string; step: number; angle?: string | null }, killSwitchOn: boolean): DraftCheck[] {
  const c: GuardContext = { ...facts.context, draft: { subject: draft.subject, body: draft.body, step: draft.step, angle: draft.angle ?? null }, killSwitch: killSwitchOn };
  const empty: DraftCheck[] = draft.subject.trim() && mainBody(draft.body) ? [] : [{ key: 'empty', label: 'Subject and body', result: 'fail', detail: 'Subject and body cannot be empty' }];
  if (!facts.reply) return [...empty, ...runDeterministicGuards(c).map(label), gapCheck(draft.subject, draft.body)];

  const words = wordCount(mainBody(draft.body));
  const slop = label(antiSlop({ ...c, draft: { ...c.draft, step: 2 } })); // the 90-word rule is for first emails
  const { original_from, newer_message } = facts.reply;
  const commits = COMMITMENT.exec(draft.body);
  return [
    ...empty,
    ...[proofLock, naming, staleProof, suppression].map((g) => label(g(c))),
    words > REPLY_WORD_LIMIT ? { ...slop, result: 'fail', detail: `${words} words (reply limit is ${REPLY_WORD_LIMIT})` } : slop,
    { key: 'recipient_lock', label: 'Recipient is the original sender', result: draft.recipient.toLowerCase() === original_from.toLowerCase() ? 'pass' : 'fail', detail: original_from },
    { key: 'thread_current', label: 'Thread is current', result: newer_message ? 'fail' : 'pass', detail: newer_message ? 'A newer message arrived after this draft' : 'No newer message' },
    { key: 'no_commitments', label: 'No price or contract promise', result: commits ? 'fail' : 'pass', detail: commits ? `Remove "${commits[0]}": prices and terms need a person` : 'None found' },
    gapCheck(draft.subject, draft.body),
    label(killSwitch(c)),
  ];
}

export const failed = (checks: DraftCheck[]) => checks.filter((x) => x.result === 'fail');
