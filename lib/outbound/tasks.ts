import type { SupabaseClient } from '@supabase/supabase-js';

export type ManualTask = {
  id: string;
  due: Date;
  channel: 'LinkedIn' | 'Call';
  step: number;
  what: string;
  /** This person's own note for the step (n8n LinkedIn text), to copy before opening LinkedIn. */
  note: string | null;
  p: { full_name: string; title: string | null; account_id: string; accounts: { name: string } | null };
};

/**
 * Manual sequence steps that are due or upcoming (LinkedIn and calls are never automated, D6). Shared by the Outbound
 * Tasks page and Ask's `list_manual_tasks` tool. Reads only.
 */
export async function loadManualTasks(db: SupabaseClient, limit = 300): Promise<ManualTask[]> {
  const { data: enr, error } = await db
    .from('sequence_enrollments')
    .select('id, person_id, current_step, created_at, people(full_name, title, account_id, accounts(name)), sequences(name, campaign_id, sequence_steps(step_order, channel, day_offset, template))')
    .eq('status', 'active')
    .limit(limit);
  if (error) throw new Error(error.message);
  const tasks = (enr ?? []).flatMap((e) => {
    const steps = ((e.sequences as unknown as { sequence_steps: { step_order: number; channel: string; day_offset: number; template: string | null }[] } | null)?.sequence_steps ?? []).sort((a, b) => a.step_order - b.step_order);
    const next = steps.find((s) => s.step_order === e.current_step + 1);
    if (!next || next.channel === 'email') return [];
    const due = new Date(new Date(e.created_at).getTime() + next.day_offset * 864e5);
    const p = e.people as unknown as ManualTask['p'];
    const campaignId = (e.sequences as unknown as { campaign_id: string } | null)?.campaign_id ?? null;
    return [{ id: e.id as string, due, channel: next.channel === 'linkedin_task' ? 'LinkedIn' : 'Call', step: next.step_order, what: next.template ?? '', note: null as string | null, p, personId: e.person_id as string, campaignId }];
  });
  // Per-person notes for these steps (artifacts of kind linkedin_note, written by n8n; D6: copy-and-open only).
  const people = [...new Set(tasks.filter((t) => t.channel === 'LinkedIn').map((t) => t.personId))];
  if (people.length) {
    const { data: notes } = await db.from('artifacts').select('person_id, campaign_id, sequence_step, current_version, artifact_versions(version, body)').eq('kind', 'linkedin_note').in('person_id', people).neq('status', 'blocked');
    for (const t of tasks) {
      const n = (notes ?? []).find((x) => x.person_id === t.personId && x.campaign_id === t.campaignId && x.sequence_step === t.step);
      const v = ((n?.artifact_versions ?? []) as { version: number; body: string }[]).find((x) => x.version === n?.current_version);
      if (v) t.note = v.body;
    }
  }
  return tasks.map((t): ManualTask => ({ id: t.id, due: t.due, channel: t.channel as ManualTask['channel'], step: t.step, what: t.what, note: t.note, p: t.p })).sort((a, b) => a.due.getTime() - b.due.getTime());
}
