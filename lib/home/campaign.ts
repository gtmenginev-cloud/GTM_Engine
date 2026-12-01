import type { SupabaseClient } from '@supabase/supabase-js';
import { STATIC_INBOUND_LEADS } from '@/lib/demo/static-engines';
import { campaignPath, inboxItemPath, routes } from '@/lib/routes';

/**
 * Campaign Home task queue and CRM data health (design/screens/Home-Campaign.dc.html). Shared by the Home page and
 * Ask's `home_task_queue` and `crm_data_health` tools, so both show the same thing. Reads only.
 */
export type HomeTask = {
  type: 'Approve' | 'Reply' | 'Lead' | 'LinkedIn' | 'Research';
  title: string;
  sub: string;
  cta: string;
  href: string;
  primary?: boolean;
  external?: boolean;
  /** MOCK: sample item from a static roadmap screen (D42), not live data. */
  static?: boolean;
};

export async function loadCampaignTasks(db: SupabaseClient, userId: string): Promise<HomeTask[]> {
  const [{ data: approvals }, { data: replies }, { data: review }, { data: enroll }] = await Promise.all([
    db.from('approvals').select('artifact_id, approver_user_id, artifacts(cohort, status, campaign_id)').eq('state', 'pending'),
    db.from('replies').select('id, classification, needs_review, body_excerpt, received_at, touches(artifact_id, artifacts(id, accounts(id, name)))').order('received_at', { ascending: false }).limit(50),
    db.from('research_answers').select('campaign_id, account_id').eq('status', 'draft').is('reviewed_by', null),
    db.from('sequence_enrollments').select('id, current_step, created_at, people(full_name, title, accounts(name)), sequences(campaign_id, sequence_steps(step_order, channel, day_offset))').eq('status', 'active').limit(200),
  ]);

  // Approvals in my name, grouped by cohort, with the number blocked by a guard.
  const mine = (approvals ?? []).filter((a) => a.approver_user_id === userId && (a.artifacts as unknown as { status: string } | null)?.status === 'pending_approval');
  const ids = mine.map((a) => a.artifact_id);
  const { data: arts } = ids.length ? await db.from('artifacts').select('id, current_version').in('id', ids) : { data: [] as { id: string; current_version: number }[] };
  const { data: vers } = ids.length ? await db.from('artifact_versions').select('id, artifact_id, version').in('artifact_id', ids) : { data: [] as { id: string; artifact_id: string; version: number }[] };
  const cur = (vers ?? []).filter((v) => arts?.find((a) => a.id === v.artifact_id)?.current_version === v.version);
  const { data: fails } = cur.length ? await db.from('guard_runs').select('artifact_version_id, guard').eq('result', 'fail').in('artifact_version_id', cur.map((v) => v.id)) : { data: [] as { artifact_version_id: string; guard: string }[] };
  const blockedArts = new Set((fails ?? []).map((f) => cur.find((v) => v.id === f.artifact_version_id)?.artifact_id));
  const staleBlocked = new Set((fails ?? []).filter((f) => f.guard === 'stale_proof').map((f) => cur.find((v) => v.id === f.artifact_version_id)?.artifact_id));
  const cohorts = new Map<string, { n: number; first: string; blocked: number; stale: number }>();
  for (const a of mine) {
    const c = (a.artifacts as unknown as { cohort: string | null })?.cohort ?? 'Drafts';
    const e = cohorts.get(c) ?? { n: 0, first: a.artifact_id, blocked: 0, stale: 0 };
    e.n++; if (blockedArts.has(a.artifact_id)) e.blocked++; if (staleBlocked.has(a.artifact_id)) e.stale++;
    cohorts.set(c, e);
  }
  const tasks: HomeTask[] = [];
  for (const [c, v] of cohorts) tasks.push({ type: 'Approve', title: `${v.n} step-1 email${v.n === 1 ? '' : 's'} · ${c.replace(/ · step 1$/, '').split(' › ').pop()}`, sub: `Grouped by cohort${v.blocked ? `; ${v.blocked} blocked${v.stale ? ' by stale proof' : ''}` : '; all guards passed'}`, cta: 'Review', href: inboxItemPath(v.first), primary: true });
  for (const r of (replies ?? []).filter((x) => x.needs_review || x.classification === 'interested' || x.classification === 'later').slice(0, 3)) {
    const t = r.touches as unknown as { artifact_id: string; artifacts: { accounts: { id: string; name: string } } } | null;
    const later = r.classification === 'later';
    tasks.push({ type: 'Reply', title: `${t?.artifacts?.accounts?.name ?? 'Reply'}: "${(r.body_excerpt ?? '').split(/(?<=[.!?])\s/)[0].slice(0, 70)}"`, sub: r.classification ? `Classified: interested${later ? ', later' : ''}` : 'Needs classification', cta: 'Handle', href: t ? inboxItemPath(t.artifact_id) : routes.inbox, primary: tasks.filter((x) => x.type === 'Reply').length === 0 });
  }
  // MOCK: the Inbound engine is a static roadmap screen (D42); this lead is its sample data.
  for (const l of STATIC_INBOUND_LEADS) tasks.push({ type: 'Lead', title: l.title, sub: l.sub, cta: 'Triage', href: routes.inbound, primary: true, static: true });
  let li = 0;
  for (const e of enroll ?? []) {
    const steps = ((e.sequences as unknown as { sequence_steps: { step_order: number; channel: string; day_offset: number }[] } | null)?.sequence_steps ?? []).sort((a, b) => a.step_order - b.step_order);
    const next = steps.find((s) => s.step_order === e.current_step + 1);
    if (next?.channel !== 'linkedin_task' || Date.now() < new Date(e.created_at).getTime() + next.day_offset * 864e5 || li >= 2) continue;
    li++;
    const p = e.people as unknown as { full_name: string; title: string | null; accounts: { name: string } | null } | null;
    tasks.push({ type: 'LinkedIn', title: `Connect with ${p?.title?.replace('Chief Technology Officer', 'CTO').replace('Vice President', 'VP') ?? ''}, ${p?.accounts?.name ?? ''}`, sub: `Step ${next.step_order} · copy note and open LinkedIn`, cta: 'Open', href: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${p?.full_name ?? ''} ${p?.accounts?.name ?? ''}`)}`, external: true });
  }
  const byCamp = new Map<string, number>();
  for (const r of review ?? []) if (r.campaign_id) byCamp.set(r.campaign_id, (byCamp.get(r.campaign_id) ?? 0) + 1);
  const { data: campNames } = byCamp.size ? await db.from('campaigns').select('id, name').in('id', [...byCamp.keys()]) : { data: [] as { id: string; name: string }[] };
  for (const [cid, n] of byCamp) tasks.push({ type: 'Research', title: `${n} cell${n === 1 ? '' : 's'} need review in the ${campNames?.find((c) => c.id === cid)?.name ?? ''} research table`, sub: 'Low confidence answers', cta: 'Review', href: campaignPath(cid, 'research') });
  return tasks;
}

export type CrmDataHealth = { duplicateAccounts: number; bouncedContacts: number; pastClients: number; championsMoved: number };

export async function loadCrmDataHealth(db: SupabaseClient): Promise<CrmDataHealth> {
  const [{ count: bounced }, { count: past }, { count: moved }, { data: names }] = await Promise.all([
    db.from('people').select('id', { count: 'exact', head: true }).eq('status', 'bounced'),
    db.from('accounts').select('id', { count: 'exact', head: true }).eq('lifecycle', 'Past client'),
    db.from('people').select('id', { count: 'exact', head: true }).eq('status', 'moved'),
    db.from('accounts').select('name'),
  ]);
  const dupes = Object.values((names ?? []).reduce<Record<string, number>>((m, a) => ({ ...m, [a.name.toLowerCase()]: (m[a.name.toLowerCase()] ?? 0) + 1 }), {})).filter((n) => n > 1).length;
  return { duplicateAccounts: dupes, bouncedContacts: bounced ?? 0, pastClients: past ?? 0, championsMoved: moved ?? 0 };
}
