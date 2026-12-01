import type { SupabaseClient } from '@supabase/supabase-js';

export type ManualTask = {
  id: string;
  due: Date;
  channel: 'LinkedIn' | 'Call';
  step: number;
  what: string;
  p: { full_name: string; title: string | null; account_id: string; accounts: { name: string } | null };
};

/**
 * Manual sequence steps that are due or upcoming (LinkedIn and calls are never automated, D6). Shared by the Outbound
 * Tasks page and Ask's `list_manual_tasks` tool. Reads only.
 */
export async function loadManualTasks(db: SupabaseClient, limit = 300): Promise<ManualTask[]> {
  const { data: enr, error } = await db
    .from('sequence_enrollments')
    .select('id, current_step, created_at, people(full_name, title, account_id, accounts(name)), sequences(name, sequence_steps(step_order, channel, day_offset, template))')
    .eq('status', 'active')
    .limit(limit);
  if (error) throw new Error(error.message);
  return (enr ?? []).flatMap((e) => {
    const steps = ((e.sequences as unknown as { sequence_steps: { step_order: number; channel: string; day_offset: number; template: string | null }[] } | null)?.sequence_steps ?? []).sort((a, b) => a.step_order - b.step_order);
    const next = steps.find((s) => s.step_order === e.current_step + 1);
    if (!next || next.channel === 'email') return [];
    const due = new Date(new Date(e.created_at).getTime() + next.day_offset * 864e5);
    const p = e.people as unknown as ManualTask['p'];
    return [{ id: e.id as string, due, channel: next.channel === 'linkedin_task' ? 'LinkedIn' : 'Call', step: next.step_order, what: next.template ?? '', p } as ManualTask];
  }).sort((a, b) => a.due.getTime() - b.due.getTime());
}
