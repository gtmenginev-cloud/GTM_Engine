import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Real-data fence (PHASE_N8N_BRIDGE.md section 3.3, DECISIONS D65). Rows pushed by n8n are real prospect data. The
 * Gemini free tier may use prompts to improve Google's products, so these rows never reach Gemini unless
 * GEMINI_PAID=true declares a billing-enabled project (D46: a declaration the code cannot verify).
 *
 * The rule lives in the database: an account is real when `source = 'n8n'` or it has an `external_ref`; people,
 * signals, research answers, artifacts and everything under them inherit it (`public.real_data(<table>)`, migration
 * 20261211000100). Ask filters on that computed field in its read layer; code paths that call Gemini on one record ask
 * the helpers below. Every helper fails closed: if the lookup fails, the record is treated as real.
 */
export const geminiPaid = (env: Record<string, string | undefined> = process.env) => env.GEMINI_PAID === 'true';

/** Guard row written instead of the AI judge for real artifacts (spec section 3.3, exact text). */
export const JUDGE_SKIPPED_DETAIL = 'AI judge skipped: real prospect data, free-tier Gemini';

/** The PostgREST computed field from the migration. */
export const FENCE_FIELD = 'real_data';

/** Tables that carry `real_data` (keep in step with the migration). */
export const FENCED_TABLES: ReadonlySet<string> = new Set([
  'accounts', 'people', 'account_locks', 'deals', 'activities', 'referrals', 'campaign_accounts', 'research_answers', 'gate_results',
  'signals', 'artifacts', 'artifact_versions', 'citations', 'guard_runs', 'approvals', 'touches', 'replies', 'sequence_enrollments',
  'jobs', 'events',
]);

/** Internal-only research answer: the vendor that runs the prospect's software today. Never shown to Ask. */
export const INCUMBENT_VENDOR_KEY = 'incumbent_vendor';

type Db = Pick<SupabaseClient, 'from'>;

export async function isRealAccount(db: Db, accountId: string | null | undefined): Promise<boolean> {
  if (!accountId) return false;
  const { data, error } = await db.from('accounts').select('source, external_ref').eq('id', accountId).maybeSingle();
  if (error) return true;
  return Boolean(data && (data.source === 'n8n' || data.external_ref));
}

export async function isRealPerson(db: Db, personId: string | null | undefined): Promise<boolean> {
  if (!personId) return false;
  const { data, error } = await db.from('people').select('account_id, external_ref').eq('id', personId).maybeSingle();
  if (error) return true;
  return Boolean(data && (data.external_ref || (await isRealAccount(db, data.account_id))));
}

export async function isRealArtifact(db: Db, artifactId: string | null | undefined): Promise<boolean> {
  if (!artifactId) return false;
  const { data, error } = await db.from('artifacts').select('account_id, person_id, external_ref').eq('id', artifactId).maybeSingle();
  if (error) return true;
  if (!data) return false;
  return Boolean(data.external_ref) || (await isRealAccount(db, data.account_id)) || (await isRealPerson(db, data.person_id));
}

export async function isRealTouch(db: Db, touchId: string | null | undefined): Promise<boolean> {
  if (!touchId) return false;
  const { data, error } = await db.from('touches').select('artifact_id').eq('id', touchId).maybeSingle();
  if (error) return true;
  return Boolean(data && (await isRealArtifact(db, data.artifact_id)));
}

/** Thrown by Gemini call paths asked to work on real data without GEMINI_PAID=true. */
export class RealDataFenceError extends Error {
  constructor(what: string) {
    super(`${what}: real prospect data (n8n) is not sent to the free-tier Gemini. Set GEMINI_PAID=true only for a billing-enabled Gemini project.`);
  }
}
