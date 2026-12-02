import type { ResearchItem } from './types';

/**
 * Rules gate for one researched fact. Pure. A flagged fact is shown with its reason and is not used in a draft until a
 * person reviews it. Rules come from GUARDRAILS_AND_EVALS.md (signal age), RESEARCH_ENGINE.md (Gate 3) and D33 (quote check).
 */
export const MIN_CONFIDENCE = 60;
export const SIGNAL_MAX_AGE_DAYS = 60;

export function gateResearchItem(i: Pick<ResearchItem, 'kind' | 'source_url' | 'confidence' | 'published_at'> & { quote_found: boolean }, now = new Date()): Pick<ResearchItem, 'gate_status' | 'gate_reason'> {
  const reasons: string[] = [];
  if (!i.source_url || !/^https?:\/\//.test(i.source_url)) reasons.push('No source link, so it cannot be cited');
  if (!i.quote_found) reasons.push('Quote not found on the cited page, so confidence is capped at 40');
  else if (i.confidence < MIN_CONFIDENCE) reasons.push(`Low confidence (${i.confidence}): a person must review it first`);
  if ((i.kind === 'job' || i.kind === 'news') && i.published_at) {
    const age = Math.floor((now.getTime() - new Date(i.published_at).getTime()) / 864e5);
    if (age > SIGNAL_MAX_AGE_DAYS) reasons.push(`${age} days old: too old to use as a why-now signal (limit ${SIGNAL_MAX_AGE_DAYS})`);
  }
  return reasons.length ? { gate_status: 'flagged', gate_reason: reasons.join('. ') } : { gate_status: 'pass', gate_reason: null };
}
