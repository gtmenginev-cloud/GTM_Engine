'use client';

import Link from 'next/link';
import { ButtonLink } from '@/components/Button';
import { Grid } from '@/components/Grid';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Tag, type Tone } from '@/components/Tag';
import { StaticNotice } from '@/components/StaticNotice';
import { PageFrame } from '@/components/shell/PageFrame';
import { routes } from '@/lib/routes';

const meetings = [
  {
    title: 'FinEdge Corp · discovery',
    time: '11:30',
    who: 'With VP Engineering and Head of QA · came from a warm intro (QA Lead)',
    points: [
      ['Why now:', '4 OutSystems maintenance roles posted 18 days ago'],
      ['Lead with:', '2-week Sprint Zero; low-code exit, 400+ apps, 70% lower cost (anonymized)'],
      ['Expect:', '"Can you keep the old app running during the rewrite?"'],
    ],
    next: true,
  },
  {
    title: 'Meridian Credit Union · scoping',
    time: '16:00',
    who: 'With CTO · stage: Scoping (AI-first testing pilot)',
    points: [
      ['Open item:', 'budget owner not confirmed (BANTT: B missing)'],
      ['Bring:', '4-week pilot plan and the credit-union sprint one-pager'],
    ],
    next: false,
  },
];

const clients: { name: string; billing: string; health: string; tone: Tone; ask: string; cta: string; to: string }[] = [
  { name: 'Northwind Logistics', billing: 'Active · billed Nov', health: 'Strong', tone: 'success', ask: 'Case study after 35% cloud cost result', cta: 'Ask', to: '#' },
  { name: 'Tidewater Retail', billing: 'Active · billed Nov', health: 'Strong', tone: 'success', ask: 'Intro to 2 target accounts their CTO knows', cta: 'Ask', to: routes.referrals },
  { name: 'Kestrel Media', billing: 'Billing stopped Oct', health: 'Past client', tone: 'neutral', ask: 'Track champions for job changes', cta: 'Open', to: routes.referrals },
];

export function HomeSeller() {
  return (
    <PageFrame
      active="home"
      home={routes.homeSeller}
      person="Rohan"
      role="Account executive"
      ask={{
        context: 'FinEdge Corp',
        question: 'Brief me for the FinEdge call. What did they say last time?',
        answer:
          "Their VP Engineering replied to the QA Lead's intro asking for the low-code exit blueprint and said licences renew in March. No objections recorded yet. Likely ones: running both platforms during migration, and data parity.",
      }}
    >
      <StaticNotice what="This Home" />
      <PageHeader title="Today, Rohan" subtitle="2 meetings · 6 open deals worth $310k · 1 deal needs attention" />

      <section aria-labelledby="seller-meetings" className="stack" style={{ gap: 12 }}>
        <h2 id="seller-meetings" className="section-title">Today's meetings</h2>
        <Grid min={380}>
          {meetings.map((m) => (
            <article
              key={m.title}
              className="card stack"
              style={{ gap: 10, borderTop: m.next ? '3px solid var(--color-primary)' : undefined }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ font: '600 16px var(--font-display)', color: 'var(--color-heading)' }}>{m.title}</strong>
                <Tag>{m.time}</Tag>
              </div>
              <div className="muted">{m.who}</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: '20px' }}>
                {m.points.map(([k, v]) => (
                  <li key={k}><strong>{k}</strong> {v}</li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8 }}>
                <ButtonLink to={routes.crmAccount} variant={m.next ? 'primary' : 'secondary'}>Open pre-read</ButtonLink>
                {m.next && <ButtonLink to={routes.crmAccount}>Account</ButtonLink>}
              </div>
            </article>
          ))}
        </Grid>
      </section>

      <Grid min={380}>
        <SectionCard title="Deals needing attention" aside={<Link href={routes.crmPipeline} style={{ fontSize: 13, fontWeight: 600 }}>Pipeline</Link>}>
          <div style={{ marginTop: 8 }}>
            <div className="list-row">
              <div>
                <div className="strong">Vantage Freight · $85k · Proposal sent</div>
                <div className="muted-sm">Quiet for 16 days · only one contact engaged</div>
              </div>
              <Tag tone="danger">At risk</Tag>
            </div>
            <div className="list-row">
              <div>
                <div className="strong">Corbin Health · $40k · Discovery</div>
                <div className="muted-sm">BANTT timeline missing</div>
              </div>
              <Tag tone="warning">Fill BANTT</Tag>
            </div>
          </div>
        </SectionCard>
        <SectionCard title="Follow-ups drafted for you">
          <div style={{ marginTop: 8 }}>
            <div className="list-row">
              <div>
                <div className="strong">Recap to Brightline PropTech</div>
                <div className="muted-sm">From yesterday's call transcript · Sprint Zero scope attached</div>
              </div>
              <ButtonLink to={routes.inbox} variant="primary">Review</ButtonLink>
            </div>
            <div className="list-row">
              <div>
                <div className="strong">Nudge to Vantage Freight CFO</div>
                <div className="muted-sm">Multi-thread the stalled proposal</div>
              </div>
              <ButtonLink to={routes.inbox}>Review</ButtonLink>
            </div>
          </div>
        </SectionCard>
      </Grid>

      <SectionCard title="My clients" aside={<span className="muted-sm">for account managers and customer success</span>}>
        <div className="table-wrap" style={{ marginTop: 10 }}>
          <table className="table" style={{ minWidth: 640 }}>
            <thead>
              <tr><th>Client</th><th>Billing</th><th>Health</th><th>Suggested ask</th></tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.name}>
                  <td className="strong">{c.name}</td>
                  <td>{c.billing}</td>
                  <td><Tag tone={c.tone}>{c.health}</Tag></td>
                  <td>{c.ask} <Link href={c.to}>{c.cta}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </PageFrame>
  );
}
