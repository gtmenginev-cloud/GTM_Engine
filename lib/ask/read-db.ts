import type { SupabaseClient } from '@supabase/supabase-js';
import { FENCED_TABLES, FENCE_FIELD, INCUMBENT_VENDOR_KEY, geminiPaid } from '@/lib/integrations/n8n/fence';

/**
 * Read-only view of the signed-in user's Supabase client for Ask tools (DECISIONS D45).
 *
 * - Only `select` is exposed: no insert, update, upsert, delete or rpc. The builder `select()` returns has filters,
 *   ordering and limits only, so a tool cannot write even by mistake.
 * - Only allowlisted tables and columns, including inside embedded resources such as `artifacts(kind, accounts(name))`.
 *   Left out on purpose: spend_ledger and budgets (admin cost data), mcp_tokens, user_roles, mailboxes, billing,
 *   research_answers.cost (hidden by a column grant), proof_items.client_name (never shown; anonymized descriptors only),
 *   profiles.email.
 * - RLS still applies on top: the client is the user's own (createClient()), never the service role.
 * - Real-data fence (D65): unless GEMINI_PAID=true, every fenced table in the select list, embeds included, gets
 *   `real_data=eq.false`, so n8n-origin rows (real prospects) never reach a tool result or the model. The incumbent
 *   vendor research answer is hidden from Ask always.
 */
const COMMON = ['id', 'created_at'];
export const READ_ALLOW: Record<string, readonly string[]> = {
  accounts: ['name', 'domain', 'parent_account_id', 'industry', 'employees', 'region', 'country', 'revenue_usd', 'technologies', 'lifecycle', 'tier', 'owner_user_id', 'source', 'is_synthetic'],
  account_locks: ['account_id', 'lock_type', 'until'],
  people: ['account_id', 'full_name', 'title', 'seniority', 'email', 'email_status', 'committee_role', 'status'],
  deals: ['account_id', 'name', 'offer_id', 'stage', 'value_usd', 'source', 'campaign_id', 'owner_user_id', 'next_step', 'health', 'bantt'],
  activities: ['account_id', 'person_id', 'kind', 'direction', 'summary', 'occurred_at'],
  campaigns: ['offer_id', 'parent_campaign_id', 'name', 'region', 'status', 'brief', 'channels', 'credit_budget', 'owner_user_id'],
  campaign_accounts: ['campaign_id', 'account_id', 'stage_reached', 'status', 'stop_reason'],
  research_answers: ['account_id', 'campaign_id', 'question_key', 'value', 'quote', 'source_url', 'confidence', 'retrieved_at', 'expires_at', 'status'],
  gate_results: ['campaign_id', 'account_id', 'gate', 'result', 'reason', 'run_at'],
  signals: ['account_id', 'kind', 'summary', 'source_url', 'confidence', 'detected_at', 'expires_at', 'status'],
  offers: ['code', 'name', 'family', 'buyer_trigger', 'active'],
  proof_items: ['code', 'offer_id', 'result_text', 'metric', 'baseline', 'anon_descriptor', 'naming', 'source_url', 'confidence', 'verified_at', 'expires_at', 'status'],
  icp_segments: ['offer_id', 'name', 'rules'],
  personas: ['name', 'pains', 'offer_ids'],
  competitors: ['name', 'domain', 'notes'],
  approvals: ['artifact_id', 'approver_user_id', 'state', 'reason', 'decided_at'],
  artifacts: ['kind', 'account_id', 'person_id', 'campaign_id', 'sequence_step', 'cohort', 'status', 'current_version', 'author_kind'],
  artifact_versions: ['artifact_id', 'version', 'subject', 'body', 'confidence'],
  citations: ['artifact_version_id', 'claim_text', 'proof_item_id', 'signal_id', 'source_url'],
  guard_runs: ['artifact_version_id', 'phase', 'guard', 'result', 'detail'],
  touches: ['artifact_id', 'status', 'sent_at'],
  replies: ['touch_id', 'received_at', 'classification', 'return_date', 'body_excerpt', 'needs_review'],
  events: ['actor', 'kind', 'ref_table', 'ref_id', 'data', 'at'],
  jobs: ['kind', 'status', 'attempts', 'max_attempts', 'last_error', 'run_after', 'payload', 'updated_at'],
  system_state: ['kill_switch', 'jobs_paused', 'jobs_paused_reason', 'set_at'],
  autonomy_settings: ['action', 'level', 'approver_rule', 'daily_cap'],
  sequences: ['campaign_id', 'name'],
  sequence_steps: ['sequence_id', 'step_order', 'channel', 'day_offset', 'template'],
  sequence_enrollments: ['person_id', 'sequence_id', 'current_step', 'status', 'paused_until'],
  profiles: ['user_id', 'full_name', 'title'],
  referrals: ['account_id', 'person_id', 'referrer_type', 'status', 'sourced_or_influenced'],
};

export class ReadDbError extends Error {}

/** Splits a PostgREST select list on top-level commas. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth < 0) throw new ReadDbError('Unbalanced select list.');
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (depth !== 0) throw new ReadDbError('Unbalanced select list.');
  return [...out, cur];
}

/**
 * Throws unless every table and column in the select list (embeds included) is allowlisted. No `*`, aliases or casts.
 * Returns every table read with its embed path ('' for the top level, 'artifacts.accounts' for a nested embed).
 */
export function checkSelect(table: string, columns: string, path = ''): { path: string; table: string }[] {
  const allowed = READ_ALLOW[table];
  if (!allowed) throw new ReadDbError(`Table "${table}" is not readable by Ask.`);
  const read = [{ path, table }];
  for (const raw of splitTop(columns)) {
    const token = raw.trim();
    const embed = /^([a-z_]+)(?:!inner)?\(([\s\S]*)\)$/.exec(token);
    if (embed) read.push(...checkSelect(embed[1], embed[2], path ? `${path}.${embed[1]}` : embed[1]));
    else if (/^[a-z_]+$/.test(token)) {
      if (!COMMON.includes(token) && !allowed.includes(token)) throw new ReadDbError(`Column "${table}.${token}" is not readable by Ask.`);
    } else throw new ReadDbError(`Unsupported select item "${token.slice(0, 40)}".`);
  }
  return read;
}

export type ReadDb = {
  select(table: string, columns: string, opts?: { count?: 'exact'; head?: boolean }): ReturnType<ReturnType<SupabaseClient['from']>['select']>;
};

/** `env` decides the fence: only GEMINI_PAID=true lets real (n8n) rows through. */
export function readDb(client: SupabaseClient, env: Record<string, string | undefined> = process.env): ReadDb {
  const fence = !geminiPaid(env);
  return Object.freeze({
    select(table: string, columns: string, opts?: { count?: 'exact'; head?: boolean }) {
      const read = checkSelect(table, columns);
      // A narrow view of the builder: chaining the generic PostgREST types here is too deep for tsc (TS2589).
      type Filterable = { eq(column: string, value: unknown): Filterable; neq(column: string, value: unknown): Filterable };
      let q = client.from(table).select(columns, opts) as unknown as Filterable;
      for (const r of read) {
        const col = (c: string) => (r.path ? `${r.path}.${c}` : c);
        if (fence && FENCED_TABLES.has(r.table)) q = q.eq(col(FENCE_FIELD), false);
        if (r.table === 'research_answers') q = q.neq(col('question_key'), INCUMBENT_VENDOR_KEY);
      }
      return q as unknown as ReturnType<ReadDb['select']>;
    },
  });
}

/**
 * Adapter for existing loaders that take a SupabaseClient but only read (loadKpi, loadManualTasks): exposes
 * `from(t).select(...)` and nothing else, so a write would fail with "not a function" instead of reaching the DB.
 */
export function selectOnlyClient(db: ReadDb): SupabaseClient {
  return { from: (table: string) => ({ select: (columns: string, opts?: { count?: 'exact'; head?: boolean }) => db.select(table, columns, opts) }) } as unknown as SupabaseClient;
}
