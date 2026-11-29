import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/** Context every metered external call carries: where to check budgets and write spend. */
export type Meter = {
  db: SupabaseClient; // service-role client
  campaignId?: string | null;
  accountId?: string | null;
  jobId?: string | null;
  /** Drafting may continue past the soft monthly limit up to the hard cap (GUARDRAILS "Budget exhausted"). */
  hardCap?: boolean;
};

export class MissingKeyError extends Error {
  constructor(public key: string) {
    super(`${key} is not set. Add it to .env.local (see .env.example). No fallback is used.`);
  }
}
