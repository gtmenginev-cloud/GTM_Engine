import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Append-only event ledger (ARCHITECTURE.md "Event"). Two writers:
 * - logUserEvent: as the signed-in user, through the log_event() function (actor = the user).
 * - logSystemEvent: with the service-role client (worker, agent, MCP server).
 */
export async function logUserEvent(supabase: SupabaseClient, kind: string, ref?: { table: string; id: string }, data: Record<string, unknown> = {}) {
  const { error } = await supabase.rpc('log_event', { p_kind: kind, p_ref_table: ref?.table ?? null, p_ref_id: ref?.id ?? null, p_data: data });
  if (error) throw new Error(`log_event failed: ${error.message}`);
}

export async function logSystemEvent(
  admin: SupabaseClient,
  actor: string,
  kind: string,
  ref?: { table: string; id: string },
  data: Record<string, unknown> = {},
) {
  const { error } = await admin.from('events').insert({ actor, kind, ref_table: ref?.table ?? null, ref_id: ref?.id ?? null, data });
  if (error) throw new Error(`event insert failed: ${error.message}`);
}
