import Link from 'next/link';
import { Btn, Card, PageTitle, Pill, S } from '@/components/design';
import { TaskQueue, type Task } from '@/components/home/TaskQueue';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { getMonthlySpend } from '@/lib/budget/summary';
import { currentQuarter, QUARTER_TARGETS } from '@/lib/config/targets';
import { createClient } from '@/lib/db/server';
import { STATIC_INBOUND_LEADS } from '@/lib/demo/static-engines';
import { accountPath, campaignPath, inboxItemPath, routes } from '@/lib/routes';

export const metadata = { title: 'Home · GTM Engine' };

/** Campaign Home (design/screens/Home-Campaign.dc.html): stats, task queue, new signals, CRM data health. */
export default async function CampaignHome() {
  const user = await requireUser();
  const db = await createClient();
  const Q = currentQuarter();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const [{ data: approvals }, { data: replies }, { data: review }, { data: enroll }, { data: signals }, { count: bounced }, { count: past }, { count: moved }, { data: names }, { data: meetings }, { data: sqlEv }, { data: gates }, { count: queued }, { data: campOffers }] = await Promise.all([
    db.from('approvals').select('artifact_id, approver_user_id, artifacts(cohort, status, campaign_id)').eq('state', 'pending'),
    db.from('replies').select('id, classification, needs_review, body_excerpt, received_at, touches(artifact_id, artifacts(id, accounts(id, name)))').order('received_at', { ascending: false }).limit(50),
    db.from('research_answers').select('campaign_id, account_id').eq('status', 'draft').is('reviewed_by', null),
    db.from('sequence_enrollments').select('id, current_step, created_at, people(full_name, title, accounts(name)), sequences(campaign_id, sequence_steps(step_order, channel, day_offset))').eq('status', 'active').limit(200),
    db.from('signals').select('id, summary, detected_at, account_id, accounts(id, name)').eq('status', 'active').order('detected_at', { ascending: false }).limit(60),
    db.from('people').select('id', { count: 'exact', head: true }).eq('status', 'bounced'),
    db.from('accounts').select('id', { count: 'exact', head: true }).eq('lifecycle', 'Past client'),
    db.from('people').select('id', { count: 'exact', head: true }).eq('status', 'moved'),
    db.from('accounts').select('name'),
    db.from('events').select('id').eq('kind', 'kpi.meeting').gte('at', monthStart),
    db.from('events').select('data').eq('kind', 'kpi.qualified_outcome').gte('at', Q.start.toISOString()),
    db.from('gate_results').select('campaign_id, account_id, gate, result, run_at').order('run_at', { ascending: false }),
    db.from('campaign_accounts').select('id', { count: 'exact', head: true }).eq('status', 'queued'),
    db.from('campaign_accounts').select('account_id, campaigns(offers(name))'),
  ]);

  // Approvals in my name, grouped by cohort, with the number blocked by a guard.
  const mine = (approvals ?? []).filter((a) => a.approver_user_id === user.id && (a.artifacts as unknown as { status: string } | null)?.status === 'pending_approval');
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
  const tasks: Task[] = [];
  for (const [c, v] of cohorts) tasks.push({ type: 'Approve', title: `${v.n} step-1 email${v.n === 1 ? '' : 's'} · ${c.replace(/ · step 1$/, '').split(' › ').pop()}`, sub: `Grouped by cohort${v.blocked ? `; ${v.blocked} blocked${v.stale ? ' by stale proof' : ''}` : '; all guards passed'}`, cta: 'Review', href: inboxItemPath(v.first), primary: true });
  for (const r of (replies ?? []).filter((x) => x.needs_review || x.classification === 'interested' || x.classification === 'later').slice(0, 3)) {
    const t = r.touches as unknown as { artifact_id: string; artifacts: { accounts: { id: string; name: string } } } | null;
    const later = r.classification === 'later';
    tasks.push({ type: 'Reply', title: `${t?.artifacts?.accounts?.name ?? 'Reply'}: "${(r.body_excerpt ?? '').split(/(?<=[.!?])\s/)[0].slice(0, 70)}"`, sub: r.classification ? `Classified: interested${later ? ', later' : ''}` : 'Needs classification', cta: 'Handle', href: t ? inboxItemPath(t.artifact_id) : routes.inbox, primary: tasks.filter((x) => x.type === 'Reply').length === 0 });
  }
  for (const l of STATIC_INBOUND_LEADS) tasks.push({ type: 'Lead', title: l.title, sub: l.sub, cta: 'Triage', href: routes.inbound, primary: true });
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

  // Stats.
  const latest = new Map<string, Map<number, string>>();
  for (const g of gates ?? []) { const k = `${g.campaign_id}:${g.account_id}`; if (!latest.has(k)) latest.set(k, new Map()); if (!latest.get(k)!.has(g.gate)) latest.get(k)!.set(g.gate, g.result); }
  const through = [...latest.values()].filter((m) => [1, 2, 3, 4, 5, 6, 7].every((n) => m.get(n) === 'pass')).length;
  const interestedMonth = (replies ?? []).filter((r) => r.received_at >= monthStart && (r.classification === 'interested' || r.classification === 'later')).length;
  const spend = can.seeCosts(user.roles) ? await getMonthlySpend() : null;
  const stats = [
    { label: 'Interested replies', value: String(interestedMonth), note: 'this month', href: routes.inbox },
    { label: 'Meetings booked', value: String(meetings?.length ?? 0), note: 'this month', href: routes.crmPipeline },
    { label: 'Accounts through gates', value: String(through), note: `${queued ?? 0} waiting on research`, href: routes.outboundCampaigns },
    { label: 'Inbound leads', value: '3 new', note: 'median wait 40 min', href: routes.inbound },
    ...(spend ? [{ label: 'Apollo credits', value: spend.apolloUsed.toLocaleString(), note: `used this month of ${spend.apolloLimit.toLocaleString()}`, href: routes.adminIntegrations }] : []),
  ];
  const sqls = (sqlEv ?? []).filter((e) => !(e.data as { baseline?: boolean })?.baseline).length;
  const offerFor = (accountId: string) => ((campOffers ?? []).find((c) => c.account_id === accountId)?.campaigns as unknown as { offers: { name: string } } | null)?.offers?.name;
  const recentSignals = (signals ?? []).filter((s) => offerFor(s.account_id)).slice(0, 4);
  const dupes = Object.values((names ?? []).reduce<Record<string, number>>((m, a) => ({ ...m, [a.name.toLowerCase()]: (m[a.name.toLowerCase()] ?? 0) + 1 }), {})).filter((n) => n > 1).length;
  const days = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));

  return (
    <main style={S.main}>
      <PageTitle title={`Today, ${user.fullName.split(' ')[0]}`} sub={`Your goal: qualified leads. ${sqls} of ${QUARTER_TARGETS.sqls} SQLs this quarter.`}
        actions={<><Btn href={routes.outboundProspect}>Find prospects</Btn><Btn href={routes.outboundCampaigns} kind="primary">New campaign</Btn></>} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12 }}>
        {stats.map((s) => (
          <Link key={s.label} className="card" href={s.href} style={{ ...S.card, padding: 14, color: '#3c4257', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#4f566b' }}>{s.label}</span>
            <span style={{ font: '700 24px Montserrat,sans-serif', color: '#1a1f36' }}>{s.value}</span>
            <span style={{ fontSize: 12 }}>{s.note}</span>
          </Link>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(420px,1fr))', gap: 16, alignItems: 'start' }}>
        <TaskQueue tasks={tasks} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card title="New signals on your accounts" id="sig">
            <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentSignals.map((s) => {
                const a = s.accounts as unknown as { id: string; name: string };
                return <li key={s.id}><Link href={accountPath(a.id)} style={{ fontWeight: 700, color: '#1a1f36' }}>{a.name}</Link> {s.summary.charAt(0).toLowerCase() + s.summary.slice(1)} · {days(s.detected_at)} days · <Pill>{offerFor(s.account_id)}</Pill></li>;
              })}
              {!recentSignals.length && <li style={S.muted}>No new signals.</li>}
            </ul>
          </Card>
          <Card title="CRM data health" id="dh">
            <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Possible duplicate accounts</span><Link href={routes.crmAccounts} style={{ fontWeight: 600 }}>{dupes}</Link></li>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Contacts with bounced email</span><Link href={routes.crmPeople} style={{ fontWeight: 600 }}>{bounced ?? 0}</Link></li>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Clients with billing stopped</span><Link href={`${routes.crmAccounts}?lifecycle=Past%20client`} style={{ fontWeight: 600 }}>{past ?? 0} → Past client</Link></li>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Champions who changed jobs</span><Link href={routes.referrals} style={{ fontWeight: 600 }}>{moved ?? 0}</Link></li>
            </ul>
          </Card>
          <Card title="Social this week" id="soc">
            <p style={{ ...S.muted, margin: '6px 0 0' }}>3 posts scheduled (CEO, Kiran, company page). 1 waiting on author approval.</p>
            <Link href={routes.contentStudio} style={{ display: 'inline-block', marginTop: 8, fontSize: 13, fontWeight: 600 }}>Open calendar</Link>
          </Card>
        </div>
      </div>
    </main>
  );
}
