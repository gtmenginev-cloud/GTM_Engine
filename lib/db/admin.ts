import 'server-only';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { serverEnv } from '../env';

/**
 * Service-role client: bypasses RLS. Server only (worker, MCP server, admin-only reads such as costs).
 * Callers MUST check the user's role first (lib/auth/permissions.ts).
 */
export function createAdminClient() {
  return createSupabaseClient(serverEnv.supabaseUrl(), serverEnv.supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
