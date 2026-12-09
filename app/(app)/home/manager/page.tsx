import Link from 'next/link';
import { Bar, Btn, CAMPAIGN_STATUS, Card, PageTitle, Pill, S, SampleTag } from '@/components/design';
import { requireUser } from '@/lib/auth/session';
import { currentQuarter, QUARTER_TARGETS } from '@/lib/config/targets';
import { createClient } from '@/lib/db/server';
import { STATIC_COVERAGE, STATIC_ENGINE_HEALTH } from '@/lib/demo/static-engines';
import { listCampaigns } from '@/lib/outbound/queries';
import { KpiPanel } from '@/components/home/KpiPanel';
import { loadKpi } from '@/lib/kpi/funnel';
import { campaignPath, inboxItemPath, routes } from '@/lib/routes';

export const metadata = { title: 'Home · GTM Engine' };

const k$ = (n: number) => (n >= 1000 ? `$${Math.round(n / 1000)}k` : `$${n}`);
const SOURCES = [['outbound', 'var(--color-primary)', 'Outbound'], ['inbound', 'var(--color-source-inbound)', 'Inbound'], ['referral', 'var(--color-source-referral)', 'Referral'], ['partner', 'var(--color-source-partner)', 'Partner']] as const;

/** Manager Home (design/screens/Home-Manager.dc.html): targets, pipeline by offering and source, leaks, waiting on you, scoreboard, engine health, coverage. */
export default async function ManagerHome() {
  const user = await requireUser();
  const db = await createClient();
  const Q = currentQuarter();
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const lastMonthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).toISOString();
  const [kpi, camps, { data: offers }, { data: deals }, { data: ev }, { data: replies }, { data: pending }, { data: proofs }, { data: state }, { data: demo }, { data: verified }, { data: accNames }] = await Promise.all([
    loadKpi(db),
    listCampaigns(db, { withCosts: null }),
    db.from('offers').select('id, code, name').order('code'),
    db.from('deals').select('offer_id, source, value_usd, stage, created_at'),
    db.from('events').select('kind, data, at').in('kind', ['kpi.qualified_outcome']).gte('at', Q.start.toISOString()),
    db.from('replies').select('classification, received_at').in('classification', ['interested', 'later']).gte('received_at', lastMonthStart < Q.start.toISOString() ? lastMonthStart : Q.start.toISOString()),
    db.from('approvals').select('artifact_id, approver_user_id, artifacts(cohort, status)').eq('state', 'pending'),
    db.from('proof_items').select('id, code, status'),
    db.from('system_state').select('jobs_paused, jobs_paused_reason, kill_switch').single(),
    db.from('events').select('id').eq('kind', 'demo.loaded').limit(1),
    db.from('people').select('account_id').eq('email_status', 'verified'),
    db.from('accounts').select('id, name'),
  ]);
  const qDeals = (deals ?? []).filter((d) => d.created_at >= Q.start.toISOString());
  const prevDeals = (deals ?? []).filter((d) => d.created_at >= Q.prevStart.toISOString() && d.created_at < Q.start.toISOString());
  const sqls = (ev ?? []).filter((e) => !(e.data as { baseline?: boolean })?.baseline).length;
  const opps = qDeals.filter((d) => ['Scoping', 'Proposal sent', 'Negotiation', 'Won'].includes(d.stage)).length;
  const pipe = qDeals.reduce((s, d) => s + Number(d.value_usd ?? 0), 0);
  const prevPipe = prevDeals.reduce((s, d) => s + Number(d.value_usd ?? 0), 0);
  const qReplies = (replies ?? []).filter((r) => r.received_at >= Q.start.toISOString()).length;
  const thisMonth = (replies ?? []).filter((r) => r.received_at >= monthStart).length;
  const lastMonth = (replies ?? []).filter((r) => r.received_at >= lastMonthStart && r.received_at < monthStart).length;
  const projected = Q.elapsed > 0 ? Math.round(sqls / Q.elapsed) : sqls;
  const tiles = [
    { label: 'SQLs', value: String(sqls), of: `/ ${QUARTER_TARGETS.sqls}`, pct: (sqls / QUARTER_TARGETS.sqls) * 100, note: projected >= QUARTER_TARGETS.sqls ? 'On track' : `Projected ${projected} at current pace`, warn: projected < QUARTER_TARGETS.sqls },
    { label: 'Opportunities', value: String(opps), of: `/ ${QUARTER_TARGETS.opportunities}`, pct: (opps / QUARTER_TARGETS.opportunities) * 100, note: opps >= QUARTER_TARGETS.opportunities * Q.elapsed ? 'On track' : 'Behind pace', warn: opps < QUARTER_TARGETS.opportunities * Q.elapsed },
    { label: 'Pipeline created', value: k$(pipe), of: '', pct: (pipe / QUARTER_TARGETS.pipelineUsd) * 100, note: `${pipe >= prevPipe ? 'Up' : 'Down'} ${k$(Math.abs(pipe - prevPipe))} vs Q${((Math.floor(Q.start.getUTCMonth() / 3) + 3) % 4) + 1}`, warn: pipe < prevPipe },
    { label: 'Interested replies', value: String(qReplies), of: 'this quarter', pct: (qReplies / QUARTER_TARGETS.interestedReplies) * 100, note: `${thisMonth >= lastMonth ? 'Up' : 'Down'} ${Math.abs(thisMonth - lastMonth)} vs last month`, warn: thisMonth < lastMonth },
  ];

  // Pipeline by offering and source ($ thousands): top three offers, the rest as Other.
  const byOffer = new Map<string, Record<string, number>>();
  for (const d of qDeals) {
    const key = d.offer_id ?? 'other';
    const m = byOffer.get(key) ?? {};
    m[d.source ?? 'outbound'] = (m[d.source ?? 'outbound'] ?? 0) + Number(d.value_usd ?? 0) / 1000;
    byOffer.set(key, m);
  }
  const ranked = [...byOffer.entries()].map(([id, m]) => ({ id, m, total: Object.values(m).reduce((a, b) => a + b, 0) })).sort((a, b) => b.total - a.total);
  const bars = ranked.slice(0, 3).map((r) => ({ name: offers?.find((o) => o.id === r.id)?.name ?? 'Other', m: r.m, total: r.total }));
  if (ranked.length > 3) {
    const m: Record<string, number> = {};
    for (const r of ranked.slice(3)) for (const [s, v] of Object.entries(r.m)) m[s] = (m[s] ?? 0) + v;
    bars.push({ name: 'Other', m, total: Object.values(m).reduce((a, b) => a + b, 0) });
  }
  const scale = Math.max(1, ...bars.map((b) => b.total)) * 1.1;

  // Leaks and alerts (all computed).
  const blocked = (pending ?? []).filter((p) => (p.artifacts as unknown as { status: string } | null)?.status === 'pending_approval');
  const { data: staleCites } = await db.from('citations').select('proof_item_id, artifact_version_id').in('proof_item_id', (proofs ?? []).filter((p) => p.status !== 'active').map((p) => p.id));
  const leaks: { color: string; strong: string; text: string; href: string; link: string }[] = [];
  for (const p of (proofs ?? []).filter((x) => x.status === 'stale' || x.status === 'conflicted')) {
    const n = new Set((staleCites ?? []).filter((c) => c.proof_item_id === p.id).map((c) => c.artifact_version_id)).size;
    leaks.push({ color: 'var(--color-warning-accent)', strong: `Proof ${p.code} is ${p.status}.`, text: n ? `${n} draft${n === 1 ? '' : 's'} blocked until refreshed.` : 'Drafts cannot cite it until refreshed.', href: routes.brain, link: 'Open' });
  }
  if (state?.jobs_paused) leaks.push({ color: 'var(--color-danger)', strong: 'Background jobs are paused.', text: state.jobs_paused_reason ?? '', href: routes.adminIntegrations, link: 'Admin' });
  for (const c of camps.filter((c) => c.status === 'active' && c.sent >= 20 && c.interested / c.sent < 0.1)) {
    leaks.push({ color: 'var(--color-info-accent)', strong: `${c.name}: ${Math.round((c.interested / c.sent) * 100)}% interested replies.`, text: `${c.interested} of ${c.sent} contacted.`, href: campaignPath(c.id, 'results'), link: 'Results' });
  }

  // Waiting on you.
  const waiting: { text: string; href: string }[] = [];
  for (const c of camps.filter((x) => x.status === 'review')) waiting.push({ text: `Launch ${c.name}${c.ownerName ? ` (${c.ownerName.split(' ')[0]})` : ''}`, href: campaignPath(c.id, 'brief') });
  const cohorts = new Map<string, { n: number; first: string }>();
  for (const p of blocked.filter((x) => x.approver_user_id === user.id)) {
    const c = (p.artifacts as unknown as { cohort: string | null })?.cohort ?? 'Drafts';
    cohorts.set(c, { n: (cohorts.get(c)?.n ?? 0) + 1, first: cohorts.get(c)?.first ?? p.artifact_id });
  }
  for (const [c, v] of cohorts) waiting.push({ text: `Approve ${v.n} draft${v.n === 1 ? '' : 's'} · ${c}`, href: inboxItemPath(v.first) });
  for (const p of (proofs ?? []).filter((x) => x.status === 'conflicted')) waiting.push({ text: `Resolve conflicted proof ${p.code}`, href: routes.brain });

  // Containers (a campaign with sub-campaigns and no accounts of its own) and finished baseline waves are not listed.
  const live = camps.filter((c) => c.status !== 'done' && !(c.accounts === 0 && camps.some((x) => x.breadcrumb.length > c.breadcrumb.length && x.breadcrumb.slice(0, c.breadcrumb.length).join('›') === c.breadcrumb.join('›'))));
  const verifiedAccounts = new Set((verified ?? []).map((p) => p.account_id)).size;
  const dupes = Object.values((accNames ?? []).reduce<Record<string, number>>((m, a) => ({ ...m, [a.name.toLowerCase()]: (m[a.name.toLowerCase()] ?? 0) + 1 }), {})).filter((n) => n > 1).length;
  const outboundMonth = thisMonth;
  const engines = [
    { name: 'Content', ...STATIC_ENGINE_HEALTH.content, href: routes.contentStudio },
    { name: 'Inbound', ...STATIC_ENGINE_HEALTH.inbound, href: routes.inbound },
    { name: 'Outbound', value: `${outboundMonth} replies`, note: 'interested this month', href: routes.outboundCampaigns },
    { name: 'Referrals', ...STATIC_ENGINE_HEALTH.referrals, href: routes.referrals },
    { name: 'CRM data', value: `${Math.round((verifiedAccounts / Math.max(1, accNames?.length ?? 1)) * 100)}%`, note: `accounts with a verified contact; ${dupes} duplicates`, href: routes.crmAccounts },
  ];
  const outboundCov = (offerId: string) => {
    const cs = camps.filter((c) => offers?.find((o) => o.id === offerId)?.name === c.offerName && c.status !== 'done');
    return cs.some((c) => c.status === 'active') ? 'Live' : cs.length ? 'Draft' : 'None';
  };
  const covTone = { Live: ['var(--color-success-soft)', 'var(--color-success)'], Draft: ['var(--color-primary-soft)', 'var(--color-primary-strong)'], None: ['var(--color-surface-muted)', 'var(--color-text-muted)'] } as Record<string, [string, string]>;
  const hour = new Date().getHours();

  return (
    <main style={S.main}>
      <PageTitle title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${user.fullName.split(' ')[0]}`} sub={`${Q.label} · ${Q.daysLeft} days left · all offerings`} tag={demo?.length ? <SampleTag /> : null} />

      <section aria-label="Targets" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16 }}>
        {tiles.map((k) => (
          <div key={k.label} className="card" style={{ ...S.card, padding: 16, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)' }}>{k.label}</span>
            <span style={{ font: '700 30px Montserrat,sans-serif', color: 'var(--color-heading)' }}>{k.value} <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-muted)' }}>{k.of}</span></span>
            <Bar pct={k.pct} color={k.warn ? 'var(--color-warning-accent)' : 'var(--color-primary)'} />
            <span style={{ fontSize: 12, color: k.warn ? 'var(--color-warning)' : 'var(--color-success)', fontWeight: 600 }}>{k.note}</span>
          </div>
        ))}
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(380px,1fr))', gap: 16, alignItems: 'start' }}>
        <Card title="Pipeline by offering and source" id="pbs" sub="Pipeline created this quarter, $ thousands">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 14 }}>
            {bars.map((b) => (
              <div key={b.name} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 48px', gap: 10, alignItems: 'center', fontSize: 13 }}>
                <span style={{ color: 'var(--color-heading)' }}>{b.name}</span>
                <div style={{ display: 'flex', height: 20, borderRadius: 4, overflow: 'hidden', background: 'var(--color-surface-muted)' }} role="img" aria-label={`${b.name}: ${SOURCES.map(([s, , l]) => `${l} ${Math.round(b.m[s] ?? 0)}`).join(', ')}`}>
                  {SOURCES.map(([s, color, l]) => <div key={s} title={`${l}: $${Math.round(b.m[s] ?? 0)}k`} style={{ width: `${((b.m[s] ?? 0) / scale) * 100}%`, background: color }} />)}
                </div>
                <span style={{ textAlign: 'right', fontWeight: 600, color: 'var(--color-heading)' }}>{Math.round(b.total)}</span>
              </div>
            ))}
            {!bars.length && <span style={S.muted}>No pipeline created this quarter yet.</span>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 14, fontSize: 12 }}>
            {SOURCES.map(([s, color, l]) => <span key={s}><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, background: color }} /> {l}</span>)}
          </div>
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card title="Leaks and alerts" id="leaks">
            <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, lineHeight: '19px' }}>
              {leaks.map((l, i) => <li key={i} style={{ paddingLeft: 12, borderLeft: `3px solid ${l.color}` }}><strong style={{ color: 'var(--color-heading)' }}>{l.strong}</strong> {l.text} <Link href={l.href}>{l.link}</Link></li>)}
              {!leaks.length && <li style={S.muted}>Nothing leaking.</li>}
            </ul>
          </Card>
          <Card title={`Waiting on you · ${waiting.length}`} id="wom">
            <ul style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              {waiting.slice(0, 6).map((w, i) => <li key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}><span>{w.text}</span><Btn small href={w.href} kind={i === 0 ? 'primary' : 'secondary'}>Review</Btn></li>)}
              {!waiting.length && <li style={S.muted}>Nothing waiting.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <Card title="Campaign scoreboard" id="camp" aside={<Link href={routes.outboundCampaigns} style={{ fontSize: 13, fontWeight: 600 }}>All campaigns</Link>}>
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
            <thead><tr>{['Campaign', 'Owner', 'Accounts', 'Interested replies', 'Meetings', 'SQLs', 'Status'].map((h) => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
            <tbody>
              {live.map((c) => {
                const ns = c.sent === 0 && (c.status === 'review' || c.status === 'draft');
                return (
                  <tr key={c.id}>
                    <td style={S.td}><Link href={campaignPath(c.id)} style={{ fontWeight: 600 }}>{c.name}</Link><div style={{ ...S.muted, fontSize: 12 }}>{c.offerName}</div></td>
                    <td style={S.td}>{c.ownerName?.split(' ')[0] ?? (c.name.includes('Partner') ? 'Partner A' : '-')}</td>
                    <td style={S.td}>{c.accounts}</td>
                    <td style={S.td}>{ns ? 'not started' : c.interested}</td>
                    <td style={S.td}>{ns ? 'not started' : c.meetings}</td>
                    <td style={{ ...S.td, fontWeight: 600, color: 'var(--color-heading)' }}>{ns ? 'not started' : c.sqls}</td>
                    <td style={S.td}><Pill tone={CAMPAIGN_STATUS[c.status]}>{CAMPAIGN_STATUS[c.status] ?? c.status}</Pill></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(420px,1fr))', gap: 16, alignItems: 'start' }}>
        <Card title="Engine health" id="eng">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginTop: 12 }}>
            {engines.map((e) => (
              <Link key={e.name} href={e.href} style={{ display: 'block', padding: 12, borderRadius: 6, background: 'var(--color-surface-muted)', color: 'var(--color-text)' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)' }}>{e.name}</div>
                <div style={{ font: '700 18px Montserrat,sans-serif', color: 'var(--color-heading)', margin: '4px 0' }}>{e.value}</div>
                <div style={{ fontSize: 12 }}>{e.note}</div>
              </Link>
            ))}
          </div>
        </Card>
        <Card title="Coverage map" id="cov" sub="What is live per offering. Empty cells offer a starter play.">
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(140px,1.6fr) repeat(4,minmax(56px,1fr))', gap: 4, fontSize: 12, marginTop: 10 }}>
            <span />{['Content', 'Inbound', 'Outbound', 'Referrals'].map((h) => <span key={h} style={{ fontWeight: 600, textAlign: 'center' }}>{h}</span>)}
            {(offers ?? []).map((o) => {
              const [c, i, r] = STATIC_COVERAGE[o.code] ?? ['None', 'None', 'None'];
              return [o.name, c, i, outboundCov(o.id), r].map((v, idx) => idx === 0
                ? <span key={o.id + idx} style={{ fontSize: 13, padding: '5px 0', color: 'var(--color-heading)' }}>{v}</span>
                : <span key={o.id + idx} style={{ fontWeight: 600, textAlign: 'center', padding: '5px 2px', borderRadius: 4, background: covTone[v][0], color: covTone[v][1] }}>{v}</span>);
            })}
          </div>
        </Card>
      </div>

      <KpiPanel kpi={kpi} />
    </main>
  );
}
