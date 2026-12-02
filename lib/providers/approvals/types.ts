import type { GuardContext } from '@/lib/guards/types';

/** Names follow docs/phases/PHASE_OUTBOUND_APPROVAL.md, so the real tables can fill the same cards. */
export const TRIAGE_LABELS = ['needs_reply', 'no_reply', 'fyi', 'escalate', 'ignore'] as const;
export type TriageLabel = (typeof TRIAGE_LABELS)[number];

/** A claim in a draft and where it comes from. `key` is M1 (a message), P1 (a proof item), A1 (an account fact) or S1 (a signal). */
export type DraftSource = { key: string; label: string; claim: string; source_url: string | null; fetched_at: string | null; confidence: number | null };

export type DraftApproval = {
  id: string;
  kind: 'email' | 'reply';
  person: { id: string; name: string; title: string | null };
  company: { id: string; name: string };
  recipient: string;
  sequence: { id: string; name: string; step: number } | null;
  /** Finishes the sentence "I drafted this email to ... because ...". */
  reason: string;
  draft_subject: string;
  draft_body: string;
  sources: DraftSource[];
  triage_label: TriageLabel | null;
  triage_reason: string | null;
  confidence: number;
  model: string;
  created_at: string;
  thread_id: string | null;
};

export type ReplyMessage = { id: string; direction: 'in' | 'out'; from_name: string; from_email: string; to_email: string; sent_at: string; body_text: string };
export type ReplyThread = {
  id: string;
  subject: string;
  person: { id: string; name: string; title: string | null } | null;
  company: { id: string; name: string } | null;
  from_name: string;
  from_email: string;
  received_at: string;
  triage_label: TriageLabel;
  triage_reason: string;
  triage_confidence: number;
  draft_id: string | null;
  handled_at: string | null;
  messages: ReplyMessage[];
};

/** A draft a person has already decided on. Feeds Analytics. */
export type DraftDecision = { id: string; sequence_id: string | null; kind: 'email' | 'reply'; outcome: 'approved' | 'edited' | 'rejected'; decided_at: string };

/** Facts the rules checks need. Stays on the server. */
export type DraftFacts = { context: Omit<GuardContext, 'draft' | 'killSwitch'>; reply: { original_from: string; newer_message: boolean } | null };

export interface ApprovalsSource {
  readonly mode: 'mock' | 'live';
  listPending(): Promise<DraftApproval[]>;
  listThreads(): Promise<ReplyThread[]>;
  listDecisions(): Promise<DraftDecision[]>;
  factsFor(draftId: string): Promise<DraftFacts | null>;
}
