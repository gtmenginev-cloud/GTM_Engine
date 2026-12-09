import Link from 'next/link';
import { Btn, Card, PageTitle, Pill, S } from '@/components/design';
import { TaskQueue } from '@/components/home/TaskQueue';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { getMonthlySpend } from '@/lib/budget/summary';
import { currentQuarter, QUARTER_TARGETS } from '@/lib/config/targets';
import { createClient } from '@/lib/db/server';
import { STATIC_HOME } from '@/lib/demo/static-engines';
import { loadCampaignTasks, loadCrmDataHealth } from '@/lib/home/campaign';
import { accountPath, routes } from '@/lib/routes';

export const metadata = { title: 'Home · GTM Engine' };

/** Campaign Home (design/screens/Home-Campaign.dc.html): stats, task queue, new signals, CRM data health. */
export default async function CampaignHome() {
  const user = await requireUser();
  const db = await createClient();
  const Q = currentQuarter();
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const [{ data: replies }, { data: signals }, { data: meetings }, { data: sqlEv }, { data: gates }, { count: queued }, { data: campOffers }, tasks, health] = await Promise.all([
    db.from('replies').select('id, classification, received_at').order('received_at', { ascending: false }).limit(50),
    db.from('signals').select('id, summary, detected_at, account_id, accounts(id, name)').eq('status', 'active').order('detected_at', { ascending: false }).limit(60),
    db.from('events').select('id').eq('kind', 'kpi.meeting').gte('at', monthStart),
    db.from('events').select('data').eq('kind', 'kpi.qualified_outcome').gte('at', Q.start.toISOString()),
    db.from('gate_results').select('campaign_id, account_id, gate, result, run_at').order('run_at', { ascending: false }),
    db.from('campaign_accounts').select('id', { count: 'exact', head: true }).eq('status', 'queued'),
    db.from('campaign_accounts').select('account_id, campaigns(offers(name))'),
    // Shared with Ask's home_task_queue and crm_data_health tools (lib/home/campaign.ts).
    loadCampaignTasks(db, user.id),
    loadCrmDataHealth(db),
  ]);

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
    { label: 'Inbound leads', ...STATIC_HOME.inboundLeadsCard, href: routes.inbound }, // MOCK: static Inbound engine (D42)
    ...(spend ? [{ label: 'Apollo credits', value: spend.apolloUsed.toLocaleString(), note: `used this month of ${spend.apolloLimit.toLocaleString()}`, href: routes.adminIntegrations }] : []),
  ];
  const sqls = (sqlEv ?? []).filter((e) => !(e.data as { baseline?: boolean })?.baseline).length;
  const offerFor = (accountId: string) => ((campOffers ?? []).find((c) => c.account_id === accountId)?.campaigns as unknown as { offers: { name: string } } | null)?.offers?.name;
  const recentSignals = (signals ?? []).filter((s) => offerFor(s.account_id)).slice(0, 4);
  const days = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 864e5));

  return (
    <main style={S.main}>
      <PageTitle title={`Today, ${user.fullName.split(' ')[0]}`} sub={`Your goal: qualified leads. ${sqls} of ${QUARTER_TARGETS.sqls} SQLs this quarter.`}
        actions={<><Btn href={routes.outboundProspect}>Find prospects</Btn><Btn href={routes.outboundCampaigns} kind="primary">New campaign</Btn></>} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12 }}>
        {stats.map((s) => (
          <Link key={s.label} className="card" href={s.href} style={{ ...S.card, padding: 14, color: 'var(--color-text)', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)' }}>{s.label}</span>
            <span style={{ font: '700 24px Montserrat,sans-serif', color: 'var(--color-heading)' }}>{s.value}</span>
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
                return <li key={s.id}><Link href={accountPath(a.id)} style={{ fontWeight: 700, color: 'var(--color-heading)' }}>{a.name}</Link> {s.summary.charAt(0).toLowerCase() + s.summary.slice(1)} · {days(s.detected_at)} days · <Pill>{offerFor(s.account_id)}</Pill></li>;
              })}
              {!recentSignals.length && <li style={S.muted}>No new signals.</li>}
            </ul>
          </Card>
          <Card title="CRM data health" id="dh">
            <ul style={{ listStyle: 'none', margin: '10px 0 0', padding: 0, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Possible duplicate accounts</span><Link href={routes.crmAccounts} style={{ fontWeight: 600 }}>{health.duplicateAccounts}</Link></li>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Contacts with bounced email</span><Link href={routes.crmPeople} style={{ fontWeight: 600 }}>{health.bouncedContacts}</Link></li>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Clients with billing stopped</span><Link href={`${routes.crmAccounts}?lifecycle=Past%20client`} style={{ fontWeight: 600 }}>{health.pastClients} → Past client</Link></li>
              <li style={{ display: 'flex', justifyContent: 'space-between' }}><span>Champions who changed jobs</span><Link href={routes.referrals} style={{ fontWeight: 600 }}>{health.championsMoved}</Link></li>
            </ul>
          </Card>
          <Card title="Social this week" id="soc">
            <p style={{ ...S.muted, margin: '6px 0 0' }}>{STATIC_HOME.socialThisWeek}</p>
            <Link href={routes.contentStudio} style={{ display: 'inline-block', marginTop: 8, fontSize: 13, fontWeight: 600 }}>Open calendar</Link>
          </Card>
        </div>
      </div>
    </main>
  );
}
