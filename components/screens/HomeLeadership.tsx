'use client';

import { ButtonLink } from '@/components/Button';
import { Grid } from '@/components/Grid';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { SourceBar, sources, Swatch } from '@/components/SourceLegend';
import { StaticNotice } from '@/components/StaticNotice';
import { PageFrame } from '@/components/shell/PageFrame';
import { routes } from '@/lib/routes';

const kpis = [
  { label: 'SQLs', value: '2', of: 'of 5', note: 'Projected 4', status: 'warn' as const },
  { label: 'Opportunities', value: '1', of: 'of 2', note: 'On track' },
  { label: 'Pipeline created', value: '$310k', note: 'Up $95k vs Q3' },
  { label: 'Partner-sourced', value: '$35k', note: 'Partner A 1 deal · Partner B none yet', status: 'neutral' as const },
];

const share = { outbound: 45, inbound: 31, referral: 13, partner: 11 };
const amounts = { outbound: '$140k', inbound: '$95k', referral: '$40k', partner: '$35k' };

const deals = [
  ['Vantage Freight', 'A4 OutSystems Exit', 'Proposal sent', '$85k', 'Outbound', 'Rohan'],
  ['Meridian Credit Union', 'A3 AI-First Testing', 'Scoping', '$60k', 'Referral', 'Rohan'],
  ['Corbin Health', 'B3 Build an agent', 'Discovery', '$40k', 'Inbound', 'Priya'],
  ['Northgate Logistics', 'A4 OutSystems Exit', 'Discovery', '$35k', 'Partner (Partner A)', 'Rohan'],
];

export function HomeLeadership() {
  return (
    <PageFrame
      active="home"
      home={routes.homeLeadership}
      person="Aftab"
      role="CEO · read-only"
      ask={{
        context: 'Leadership view',
        question: 'How much pipeline came from partners this quarter vs direct?',
        answer:
          'Partners sourced $35k (11%), all from Partner A on one A4 deal. Direct sources produced $275k: outbound $140k, inbound $95k, referrals $40k. Partner B has no registered deals yet.',
      }}
    >
      <StaticNotice what="This Home" />
      <PageHeader title="GTM this quarter" subtitle="Q4 2026 · updated hourly · inboxes of leadership are not connected" />

      <section aria-label="Headline numbers">
        <Grid min={200} style={{ alignItems: 'stretch' }}>
          {kpis.map((k) => (
            <KpiCard key={k.label} {...k} />
          ))}
        </Grid>
      </section>

      <Grid min={380}>
        <SectionCard title="Where pipeline comes from" subtitle="Share of pipeline created this quarter">
          <div style={{ marginTop: 12 }}>
            <SourceBar values={share} total={100} height={28} radius={6} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 12, fontSize: 13 }}>
            {sources.map((s) => (
              <span key={s.key}>
                <Swatch color={s.color} /> {s.label} {share[s.key]}% · {amounts[s.key]}
              </span>
            ))}
          </div>
        </SectionCard>
        <SectionCard title="Waiting for your approval · 2">
          <div style={{ marginTop: 8 }}>
            <div className="list-row">
              <div>
                <div className="strong">LinkedIn post: "AI speed, minus the slop"</div>
                <div className="muted-sm">Drafted from your ISQ talk · all numbers sourced</div>
              </div>
              <ButtonLink to={routes.inbox} variant="primary">Review</ButtonLink>
            </div>
            <div className="list-row">
              <div>
                <div className="strong">C-level email cohort, A4 wave 3 (12 emails)</div>
                <div className="muted-sm">Sends from your indexnine.tech mailbox · or delegate to Mauli</div>
              </div>
              <ButtonLink to={routes.inbox}>Review</ButtonLink>
            </div>
          </div>
        </SectionCard>
      </Grid>

      <SectionCard title="Top deals">
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="table" style={{ minWidth: 640 }}>
            <thead>
              <tr><th>Account</th><th>Offering</th><th>Stage</th><th>Value</th><th>Source</th><th>Owner</th></tr>
            </thead>
            <tbody>
              {deals.map(([account, ...rest]) => (
                <tr key={account}>
                  <td className="strong">{account}</td>
                  {rest.map((v, i) => <td key={i}>{v}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </PageFrame>
  );
}
