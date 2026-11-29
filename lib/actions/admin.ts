'use server';

import { revalidatePath } from 'next/cache';
import { can } from '@/lib/auth/roles';
import { requireRole, requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { hashToken, newToken } from '@/lib/mcp/auth';

type R<T = object> = ({ ok: true } & T) | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : String(e) });

export async function setBudget(budgetId: string, limit: number): Promise<R> {
  try {
    await requireRole(can.seeCosts);
    if (!(limit >= 0)) throw new Error('Limit must be 0 or more');
    const db = await createClient();
    const { error } = await db.from('budgets').update({ limit_units: limit, hard_cap_units: limit }).eq('id', budgetId);
    if (error) throw new Error(error.message);
    await db.rpc('log_event', { p_kind: 'budget.changed', p_ref_table: 'budgets', p_ref_id: budgetId, p_data: { limit } });
    revalidatePath('/admin/integrations');
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function resumeJobs(): Promise<R> {
  try {
    await requireRole(can.seeCosts);
    const db = await createClient();
    const { error } = await db.rpc('resume_jobs');
    if (error) throw new Error(error.message);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

export async function setAutonomy(id: string, level: 'L0' | 'L1' | 'L2' | 'L3', dailyCap: number | null): Promise<R> {
  try {
    await requireRole(can.seeCosts);
    const db = await createClient();
    const { error } = await db.from('autonomy_settings').update({ level, daily_cap: dailyCap }).eq('id', id);
    if (error) throw new Error(error.message);
    await db.rpc('log_event', { p_kind: 'autonomy.changed', p_ref_table: 'autonomy_settings', p_ref_id: id, p_data: { level, dailyCap } });
    revalidatePath('/admin/guardrails');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Creates a Claude connector token for the signed-in user. Shown once; only its hash is stored. */
export async function createMcpToken(name: string): Promise<R<{ token: string }>> {
  try {
    const user = await requireUser();
    if (!can.isMember(user.roles)) throw new Error('No role');
    const token = newToken();
    const admin = createAdminClient();
    const { error } = await admin.from('mcp_tokens').insert({ user_id: user.id, name: name || 'Claude', token_hash: hashToken(token) });
    if (error) throw new Error(error.message);
    await admin.from('events').insert({ actor: user.id, kind: 'mcp.token_created', data: { name } });
    revalidatePath('/admin/integrations');
    return { ok: true, token };
  } catch (e) { return fail(e); }
}

export async function revokeMcpToken(id: string): Promise<R> {
  try {
    await requireUser();
    const db = await createClient();
    const { error } = await db.from('mcp_tokens').update({ revoked_at: new Date().toISOString() }).eq('id', id);
    if (error) throw new Error(error.message);
    revalidatePath('/admin/integrations');
    return { ok: true };
  } catch (e) { return fail(e); }
}
