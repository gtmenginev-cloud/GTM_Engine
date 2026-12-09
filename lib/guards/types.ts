export type GuardName =
  | 'proof_lock' | 'naming' | 'stale_proof' | 'account_lock' | 'suppression' | 'signal_age' | 'anti_slop'
  | 'message_history' | 'one_active_sequence' | 'caps' | 'region_policy' | 'kill_switch' | 'vendor_name' | 'llm_judge';

export type GuardResult = { guard: GuardName; result: 'pass' | 'fail' | 'warn'; detail: string };
export type Phase = 'draft' | 'send';

export const GUARD_LABEL: Record<GuardName, string> = {
  proof_lock: 'Proof lock', naming: 'Client naming', stale_proof: 'Stale or conflicted proof', account_lock: 'Account lock',
  suppression: 'Suppression', signal_age: 'Signal age', anti_slop: 'Anti-slop and length', message_history: 'Message history',
  one_active_sequence: 'One active sequence', caps: 'Send caps', region_policy: 'Region policy', kill_switch: 'Kill switch', vendor_name: 'Incumbent vendor not named', llm_judge: 'Relevance and tone (AI judge)',
};

export type ProofFact = { id: string; code: string; resultText: string; metric: string | null; anonDescriptor: string; clientName: string | null; naming: string; status: string; expiresAt: string | null };
export type SignalFact = { id: string; summary: string; sourceUrl: string | null; detectedAt: string; status: string };

export type GuardContext = {
  phase: Phase;
  draft: { subject: string; body: string; step: number; angle: string | null };
  citations: { proofItemId: string | null; signalId: string | null; sourceUrl: string | null; claimText: string }[];
  proofItems: ProofFact[]; // all proof items (to detect naming and to resolve citations)
  signals: SignalFact[]; // signals cited by the draft
  clientNames: string[]; // current and past client account names
  account: { name: string; region: string | null; country: string | null; locks: { lockType: string; until: string | null; heldBy: string | null }[] };
  recipient: { email: string | null; domain: string; suppressedEmail: { reason: string } | null; suppressedDomain: { reason: string } | null };
  history: { angles: string[] }; // angles already sent to this contact
  enrollment: { activeElsewhere: string | null };
  mailbox: { sentToday: number; dailyCap: number; bounceRate: number; bounceThreshold: number; status: string } | null;
  killSwitch: boolean;
  bannedPhrases: string[];
  signalMaxAgeDays: number;
  /** Internal-only incumbent vendor of the account (n8n bridge): its name and website domain. Never in a draft. */
  vendorTerms?: string[];
  now?: Date;
};
