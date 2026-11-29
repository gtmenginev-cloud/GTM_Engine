import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { KpiPanel } from '@/components/home/KpiPanel';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { loadKpi } from '@/lib/kpi/funnel';
import { listCampaigns } from '@/lib/outbound/queries';
import { campaignPath, inboxItemPath, routes } from '@/lib/routes';

export const metadata = { title: 'Home · GTM Engine' };

/** Manager Home: are we on track (KPI), what is waiting on me, where are we leaking, campaign scoreboard. */
export default async function ManagerHome() {
  const user = await requireUser();
  const db = await createClient();
  const showCosts = can.seeCosts(user.roles);
  const [kpi, camps, { data: pending }, { data: proofs }, { data: deals }, { data: alerts }, { data: state }] = await Promise.all([
    loadKpi(db),
    listCampaigns(db, { withCosts: showCosts ? createAdminClient() : null }),
    db.from('approvals').select('artifact_id, approver_user_id, artifacts(cohort, accounts(name))').eq('state', 'pending').limit(50),
    db.from('proof_items').select('code, status, result_text').in('status', ['stale', 'conflicted']),
    db.from('deals').select('source, stage, value_usd'),
    db.from('events').select('kind, data, at').in('kind', ['budget.exceeded', 'job.failed', 'send.blocked', 'approval.nudged']).order('at', { ascending: false }).limit(8),
    db.from('system_state').select('jobs_paused, jobs_paused_reason').single(),
  ]);
  const mine = (pending ?? []).filter((p) => p.approver_user_id === user.id || !p.approver_user_id);
  const open = (deals ?? []).filter((d) => !['Won', 'Lost'].includes(d.stage));
  const bySource = Object.entries(open.reduce<Record<string, number>>((m, d) => ({ ...m, [d.source ?? 'unknown']: (m[d.source ?? 'unknown'] ?? 0) + Number(d.value_usd ?? 0) }), {})).sort((a, b) => b[1] - a[1]);

  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader title={`Good day, ${user.fullName.split(' ')[0]}`} subtitle="Are we on track, where are we leaking, what is waiting on you." />
      {(state?.jobs_paused || (proofs ?? []).length > 0) && (
        <div className="card stack" style={{ gap: 6, borderColor: 'var(--color-warning-accent)', background: 'var(--color-warning-soft)' }} role="alert">
          {state?.jobs_paused && <div><strong className="strong">Background jobs are paused.</strong> {state.jobs_paused_reason} <Link href={routes.adminIntegrations}>Admin</Link></div>}
          {(proofs ?? []).map((p) => <div key={p.code}><strong className="strong">Proof {p.code} is {p.status}.</strong> Drafts citing it are blocked until it is fixed. <Link href={routes.brain}>Open</Link></div>)}
        </div>
      )}
      <KpiPanel kpi={kpi} />
      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <SectionCard title={`Waiting on you · ${mine.length}`} style={{ flex: '1 1 340px' }}>
          <ul style={{ paddingLeft: 18, margin: '8px 0 0', fontSize: 14, lineHeight: '24px' }}>
            {mine.slice(0, 8).map((p) => {
              const a = p.artifacts as unknown as { cohort: string | null; accounts: { name: string } | null } | null;
              return <li key={p.artifact_id}><Link href={inboxItemPath(p.artifact_id)}>{a?.accounts?.name ?? 'Draft'}</Link> <span className="muted-sm">{a?.cohort}</span></li>;
            })}
            {!mine.length && <li className="muted">Nothing waiting.</li>}
          </ul>
        </SectionCard>
        <SectionCard title="Open pipeline by source" style={{ flex: '1 1 340px' }}>
          <table className="table" style={{ marginTop: 8 }}>
            <thead><tr><th scope="col">Source</th><th scope="col">Open value</th></tr></thead>
            <tbody>{bySource.map(([s, v]) => <tr key={s}><td>{s}</td><td>${Math.round(v / 1000).toLocaleString()}k</td></tr>)}</tbody>
          </table>
        </SectionCard>
      </div>
      <SectionCard title="Campaign scoreboard" aside={<Link href={routes.outboundCampaigns} style={{ fontSize: 13, fontWeight: 600 }}>All campaigns</Link>}>
        <table className="table" style={{ marginTop: 8 }}>
          <thead><tr><th scope="col">Campaign</th><th scope="col">Researched</th><th scope="col">Gates passed</th><th scope="col">Contacted</th><th scope="col">Engaged</th><th scope="col">Meetings</th><th scope="col">SQLs</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {camps.filter((c) => c.status !== 'done').map((c) => (
              <tr key={c.id}><td><Link href={campaignPath(c.id)} style={{ fontWeight: 600 }}>{c.breadcrumb.join(' › ')}</Link></td><td>{c.researched}/{c.accounts}</td><td>{c.gatesPassed}</td><td>{c.sent}</td><td>{c.interested}</td><td>{c.meetings}</td><td>{c.sqls}</td><td><StatusBadge status={c.status} /></td></tr>
            ))}
          </tbody>
        </table>
      </SectionCard>
      <SectionCard title="Leaks and alerts">
        <ul style={{ paddingLeft: 18, margin: '8px 0 0', fontSize: 13, lineHeight: '22px' }}>
          {(alerts ?? []).map((a, i) => <li key={i}><strong>{a.kind}</strong> · {new Date(a.at).toLocaleString()} · {String((a.data as Record<string, unknown>)?.reason ?? (a.data as Record<string, unknown>)?.error ?? '')}</li>)}
          {!alerts?.length && <li className="muted">No alerts.</li>}
        </ul>
      </SectionCard>
    </main>
  );
}
