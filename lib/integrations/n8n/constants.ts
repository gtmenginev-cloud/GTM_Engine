/** Shared constants of the n8n bridge (no server-only imports, so scripts and client components can use them). */
export const VD_CAMPAIGN_NAME = 'Vendor displacement';
export const N8N_COHORT_LABEL = '(n8n)';

/**
 * The campaign's sequence (owner decision Q2, 9 Dec): email, LinkedIn, email, LinkedIn, email. Artifacts use the
 * step order as `sequence_step`, like the rest of the app (execute.ts enrols at it; tasks read the next step).
 */
export const VD_SEQUENCE = [
  { step: 1, channel: 'email', day: 0, n8n: 'email1', template: 'Email 1 (n8n draft, approved in the Inbox)' },
  { step: 2, channel: 'linkedin_task', day: 2, n8n: 'linkedin1', template: 'LinkedIn connection note (manual: copy the note and open LinkedIn)' },
  { step: 3, channel: 'email', day: 4, n8n: 'email2', template: 'Email 2 (n8n draft, approved in the Inbox when due)' },
  { step: 4, channel: 'linkedin_task', day: 7, n8n: 'linkedin2', template: 'LinkedIn follow-up message (manual: copy the message and open LinkedIn)' },
  { step: 5, channel: 'email', day: 10, n8n: 'email3', template: 'Email 3 (n8n draft, approved in the Inbox when due)' },
] as const;

/** Anonymized proof items the drafts rely on; created by scripts/n8n/ensure-proof-items.ts after the owner confirms the wording. */
export const VD_PROOF = { costResult: 'PV-VD-01', handoverTime: 'PV-VD-02', auditOffer: 'PV-VD-03' } as const;

export const externalRef = {
  email: (key: string, n: 1 | 2 | 3) => `${key}:${n}`,
  linkedin: (key: string, n: 1 | 2) => `${key}:li${n}`,
};

/** Research answer keys for the account brief synced from n8n (PHASE_CLAUDE_RESEARCH.md section 5). */
export const BRIEF_KEYS = { brief: 'account_brief', sources: 'brief_sources', model: 'research_model' } as const;
export const BRIEF_KEY_SET: ReadonlySet<string> = new Set(Object.values(BRIEF_KEYS));
