'use client';

import Link from 'next/link';
import { ButtonLink } from '@/components/Button';
import { Grid } from '@/components/Grid';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { SourceBar, sources, Swatch, type SourceKey } from '@/components/SourceLegend';
import { StatTile } from '@/components/StatTile';
import { Tag, type Tone } from '@/components/Tag';
import { PageFrame, useAsk } from '@/components/shell/PageFrame';
import { routes } from '@/lib/routes';

const kpis = [
  { label: 'SQLs', value: '2', of: '/ 5', progress: 40, note: 'Projected 4 at current pace', status: 'warn' as const },
  { label: 'Opportunities', value: '1', of: '/ 2', progress: 50, note: 'On track' },
  { label: 'Pipeline created', value: '$310k', progress: 62, note: 'Up $95k vs Q3' },
  { label: 'Interested replies', value: '11', of: 'this quarter', progress: 55, note: 'Down 2 vs last month', status: 'warn' as const },
];

const pipeline: { name: string; values: Record<SourceKey, number> }[] = [
  { name: 'A4 OutSystems Exit', values: { outbound: 90, inbound: 40, referral: 30, partner: 20 } },
  { name: 'A3 AI-First Testing', values: { outbound: 50, inbound: 20, referral: 0, partner: 15 } },
  { name: 'B3 Build an agent', values: { outbound: 0, inbound: 25, referral: 10, partner: 0 } },
  { name: 'Other', values: { outbound: 0, inbound: 10, referral: 0, partner: 0 } },
];

type CampaignStatus = 'Live' | 'Review' | 'Paused';
const statusTone: Record<CampaignStatus, Tone> = { Live: 'success', Review: 'warning', Paused: 'neutral' };
const campaigns: { name: string; offering: string; owner: string; accounts: string; replies: string; meetings: string; sqls: string; status: CampaignStatus }[] = [
  { name: 'OutSystems Exit · wave 3', offering: 'A4', owner: 'Mauli', accounts: '64', replies: '4', meetings: '2', sqls: '1', status: 'Live' },
  { name: 'AI-First Testing · verticals', offering: 'A3', owner: 'Mauli', accounts: '150', replies: '5', meetings: '2', sqls: '1', status: 'Live' },
  { name: 'Credit-union testing sprint', offering: 'A3', owner: 'Mauli', accounts: '40', replies: 'not started', meetings: 'not started', sqls: 'not started', status: 'Review' },
  { name: 'OutSystems via FFWD', offering: 'A4, partner', owner: 'FFWD', accounts: '22', replies: '2', meetings: '1', sqls: '0', status: 'Live' },
  { name: 'Robot Framework displacement', offering: 'A3', owner: 'Mauli', accounts: '35', replies: '0', meetings: '0', sqls: '0', status: 'Paused' },
];

const engines = [
  { name: 'Content', value: '7 / 12', note: 'posts this month', to: routes.contentStudio },
  { name: 'Inbound', value: '14 leads', note: 'AI visibility 21%', to: routes.inbound },
  { name: 'Outbound', value: '4 replies', note: 'interested this month', to: routes.outboundCampaigns },
  { name: 'Referrals', value: '5 asks', note: '2 intros made', to: routes.referrals },
  { name: 'CRM data', value: '91%', note: 'accounts verified; 12 duplicates', to: routes.crmAccounts },
];

type Cov = 'Live' | 'Draft' | 'None';
const covStyle: Record<Cov, { background: string; color: string }> = {
  Live: { background: 'var(--color-success-soft)', color: 'var(--color-success)' },
  Draft: { background: 'var(--color-primary-soft)', color: 'var(--color-primary-strong)' },
  None: { background: 'var(--color-surface-muted)', color: 'var(--color-text-muted)' },
};
const coverage: [string, Cov, Cov, Cov, Cov][] = [
  ['A1 Transform', 'None', 'Draft', 'None', 'None'],
  ['A2 Build new', 'Draft', 'Live', 'None', 'None'],
  ['A3 AI-First Testing', 'Live', 'Live', 'Live', 'Draft'],
  ['A4 OutSystems Exit', 'Live', 'Live', 'Live', 'Live'],
  ['A5 SNAP harness', 'None', 'None', 'None', 'None'],
  ['B1 Assess readiness', 'None', 'Draft', 'None', 'None'],
  ['B2 Move one KPI', 'None', 'None', 'None', 'None'],
  ['B3 Build an agent', 'Draft', 'Live', 'None', 'Draft'],
];

const waiting = [
  { label: 'Launch A3 credit-union wave (Mauli)', to: routes.outboundCampaign, primary: true },
  { label: 'FFWD registered Northgate Logistics', to: routes.referrals },
  { label: 'Low-code exit blueprint, final sign-off', to: routes.contentStudio },
  { label: 'Raise A4 Apollo credit budget to 3,000', to: routes.adminIntegrations },
];

function Alert({ accent, children }: { accent: string; children: React.ReactNode }) {
  return <li style={{ paddingLeft: 12, borderLeft: `3px solid ${accent}` }}>{children}</li>;
}

function LeaksCard() {
  const { toggleAsk } = useAsk();
  return (
    <SectionCard title="Leaks and alerts">
      <ul className="plain-list stack" style={{ margin: '12px 0 0', gap: 10, fontSize: 13, lineHeight: '19px' }}>
        <Alert accent="var(--color-warning-accent)">
          <strong className="strong">A4 wave 3: interested replies 6% to 3%.</strong> Step 2 repeats the wave 1 angle.{' '}
          <a href="#" onClick={(e) => { e.preventDefault(); toggleAsk(); }}>Ask why</a>
        </Alert>
        <Alert accent="var(--color-warning-accent)">
          <strong className="strong">Proof PV-A4-01 is stale.</strong> 41 drafts blocked until refreshed. <Link href={routes.brain}>Open</Link>
        </Alert>
        <Alert accent="var(--color-info-accent)">
          <strong className="strong">Inbound speed-to-lead 9h on Friday.</strong> 2 leads waited overnight.{' '}
          <Link href={routes.inbound}>Leads inbox</Link>
        </Alert>
      </ul>
    </SectionCard>
  );
}

export function HomeManager() {
  return (
    <PageFrame
      active="home"
      home={routes.homeManager}
      person="Neeraj"
      role="Marketing manager"
      ask={{
        context: 'Home',
        question: 'Why did A4 replies drop this month?',
        answer:
          'Interested replies on A4 OutSystems Exit fell from 6% to 3% after wave 3 started.\n\nTwo causes stand out: step 2 reuses the ROI-calculator angle these contacts already got in wave 1, and 41 drafts cite proof PV-A4-01, which went stale on 20 Nov.',
      }}
    >
      <PageHeader
        title="Good morning, Neeraj"
        subtitle="Q4 2026 (Oct to Dec) · 33 days left · all offerings"
        actions={<Tag tone="warning">Sample data</Tag>}
      />

      <section aria-label="Targets">
        <Grid min={200} style={{ alignItems: 'stretch' }}>
          {kpis.map((k) => (
            <KpiCard key={k.label} {...k} />
          ))}
        </Grid>
      </section>

      <Grid min={380}>
        <SectionCard title="Pipeline by offering and source" subtitle="Pipeline created this quarter, $ thousands">
          <div className="stack" style={{ gap: 12, marginTop: 14 }}>
            {pipeline.map((b) => {
              const total = Object.values(b.values).reduce((a, n) => a + n, 0);
              return (
                <div key={b.name} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 48px', gap: 10, alignItems: 'center', fontSize: 13 }}>
                  <span style={{ color: 'var(--color-heading)' }}>{b.name}</span>
                  <SourceBar values={b.values} total={200} />
                  <span className="strong" style={{ textAlign: 'right' }}>{total}</span>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 14, fontSize: 12 }}>
            {sources.map((s) => (
              <span key={s.key}>
                <Swatch color={s.color} /> {s.label}
              </span>
            ))}
          </div>
        </SectionCard>

        <div className="stack" style={{ gap: 16 }}>
          <LeaksCard />
          <SectionCard title={`Waiting on you · ${waiting.length}`}>
            <ul className="plain-list stack" style={{ margin: '12px 0 0', gap: 8, fontSize: 13 }}>
              {waiting.map((w) => (
                <li key={w.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <span>{w.label}</span>
                  <ButtonLink to={w.to} size="sm" variant={w.primary ? 'primary' : 'secondary'}>
                    Review
                  </ButtonLink>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      </Grid>

      <SectionCard
        title="Campaign scoreboard"
        aside={<Link href={routes.outboundCampaigns} style={{ fontSize: 13, fontWeight: 600 }}>All campaigns</Link>}
      >
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="table" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>Campaign</th><th>Owner</th><th>Accounts</th><th>Interested replies</th><th>Meetings</th><th>SQLs</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.name}>
                  <td>
                    <Link href={routes.outboundCampaign} style={{ fontWeight: 600 }}>{c.name}</Link>
                    <div className="muted-sm">{c.offering}</div>
                  </td>
                  <td>{c.owner}</td>
                  <td>{c.accounts}</td>
                  <td>{c.replies}</td>
                  <td>{c.meetings}</td>
                  <td className="strong">{c.sqls}</td>
                  <td><Tag tone={statusTone[c.status]}>{c.status}</Tag></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <Grid min={420}>
        <SectionCard title="Engine health">
          <Grid min={150} gap={10} style={{ marginTop: 12 }}>
            {engines.map((e) => (
              <StatTile key={e.name} variant="muted" valueSize={18} label={e.name} value={e.value} note={e.note} to={e.to} />
            ))}
          </Grid>
        </SectionCard>
        <SectionCard title="Coverage map" subtitle="What is live per offering. Empty cells offer a starter play.">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(140px,1.6fr) repeat(4,minmax(56px,1fr))',
              gap: 4,
              fontSize: 12,
              marginTop: 10,
            }}
          >
            <span />
            {['Content', 'Inbound', 'Outbound', 'Referrals'].map((h) => (
              <span key={h} style={{ fontWeight: 600, textAlign: 'center' }}>{h}</span>
            ))}
            {coverage.map(([name, ...cells]) => (
              <div key={name} style={{ display: 'contents' }}>
                <span style={{ fontSize: 13, padding: '5px 0', color: 'var(--color-heading)' }}>{name}</span>
                {cells.map((c, i) => (
                  <span key={i} style={{ fontWeight: 600, textAlign: 'center', padding: '5px 2px', borderRadius: 4, ...covStyle[c] }}>
                    {c}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </SectionCard>
      </Grid>
    </PageFrame>
  );
}
