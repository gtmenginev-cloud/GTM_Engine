'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/db/server';
import { requireUser } from '@/lib/auth/session';
import { can } from '@/lib/auth/roles';

export type KillSwitchResult = { ok: true; on: boolean; frozen: number } | { ok: false; error: string };

/** Toggles system_state.kill_switch through set_kill_switch(), which also freezes queued sends and writes events. */
export async function setKillSwitch(on: boolean): Promise<KillSwitchResult> {
  const user = await requireUser();
  if (!on && !can.turnKillSwitchOff(user.roles)) return { ok: false, error: 'Only an admin or manager can turn the kill switch off.' };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('set_kill_switch', { p_on: on });
  if (error) return { ok: false, error: error.message };
  const { data: ev } = await supabase
    .from('events')
    .select('data')
    .eq('kind', on ? 'kill_switch.on' : 'kill_switch.off')
    .order('at', { ascending: false })
    .limit(1)
    .maybeSingle();
  revalidatePath('/', 'layout');
  return { ok: true, on: Boolean((data as { kill_switch?: boolean } | null)?.kill_switch), frozen: Number((ev?.data as { frozen_touches?: number } | null)?.frozen_touches ?? 0) };
}
