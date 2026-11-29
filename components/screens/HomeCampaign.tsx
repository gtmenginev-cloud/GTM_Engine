'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ButtonLink } from '@/components/Button';
import { Grid } from '@/components/Grid';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatTile } from '@/components/StatTile';
import { Tag, type Tone } from '@/components/Tag';
import { PageFrame } from '@/components/shell/PageFrame';
import { routes } from '@/lib/routes';

type TaskType = 'Approve' | 'Reply' | 'LinkedIn' | 'Lead' | 'Research';
const typeTone: Record<TaskType, Tone> = { Approve: 'primary', Reply: 'success', LinkedIn: 'neutral', Lead: 'warning', Research: 'neutral' };

const tasks: { type: TaskType; title: string; sub: string; cta: string; to: string; primary?: boolean }[] = [
  { type: 'Approve', title: '12 step-1 emails · OutSystems Exit wave 3', sub: 'Grouped by cohort; 1 blocked by stale proof', cta: 'Review', to: routes.inbox, primary: true },
  { type: 'Reply', title: 'FinEdge Corp: "Send the blueprint, then let us talk in Jan"', sub: 'Classified: interested, later', cta: 'Handle', to: routes.inbox, primary: true },
  { type: 'Lead', title: 'Inbound: Corvel Health CTO via Concierge', sub: 'Fit 82 · waiting 40 min', cta: 'Triage', to: routes.inbound, primary: true },
  { type: 'LinkedIn', title: 'Connect with VP Eng, Halcyon Payments', sub: 'Step 2 · copy note and open LinkedIn', cta: 'Open', to: '#' },
  { type: 'LinkedIn', title: 'Comment on Northgate CTO post', sub: 'Step 3 · suggested comment ready', cta: 'Open', to: '#' },
  { type: 'Research', title: '9 cells need review in A3 research table', sub: 'Low confidence answers', cta: 'Review', to: routes.outboundCampaign },
];

const tabs: { key: 'all' | TaskType; label: string }[] = [
  { key: 'all', label: `All ${tasks.length}` },
  { key: 'Approve', label: 'Approve' },
  { key: 'Reply', label: 'Replies' },
  { key: 'LinkedIn', label: 'LinkedIn' },
];

const stats = [
  { label: 'Interested replies', value: '4', note: 'this month', to: routes.inbox },
  { label: 'Meetings booked', value: '3', note: 'this month', to: routes.crmPipeline },
  { label: 'Accounts through gates', value: '31', note: '9 waiting on research', to: routes.outboundCampaign },
  { label: 'Inbound leads', value: '3 new', note: 'median wait 40 min', to: routes.inbound },
  { label: 'Apollo credits', value: '1,180', note: 'used this month of 3,000', to: routes.adminIntegrations },
];

const signals = [
  { account: 'Halcyon Payments', text: 'posted 3 OutSystems migration roles · 2 days', offering: 'A4' },
  { account: 'Meridian Credit Union', text: 'new VP Engineering, 30 days in seat', offering: 'A3' },
  { account: 'Vantage Freight', text: 'visited the OutSystems migration page 3 times', offering: 'A4' },
  { account: 'Brightline PropTech', text: 'app store reviews mention release bugs', offering: 'A3' },
];

const health = [
  { label: 'Possible duplicate accounts', value: '12', to: routes.crmAccounts },
  { label: 'Contacts with bounced email', value: '7', to: routes.crmAccounts },
  { label: 'Clients with billing stopped this month', value: '2 → Past client', to: routes.crmAccounts },
  { label: 'Champions who changed jobs', value: '3', to: routes.referrals },
];

export function HomeCampaign() {
  const [tab, setTab] = useState<'all' | TaskType>('all');
  const shown = tab === 'all' ? tasks : tasks.filter((t) => t.type === tab);

  return (
    <PageFrame
      active="home"
      home={routes.homeCampaign}
      person="Mauli"
      role="Campaigns and data"
      ask={{
        context: 'Your task queue',
        question: 'Which accounts should I work first today?',
        answer:
          "Start with Halcyon Payments: fresh OutSystems hiring signal, revenue confirmed at $140M, and no owner lock. Then Meridian Credit Union: new VP Engineering, and Govind's QA Lead worked with her at a previous company, so ask for the intro before any cold email.",
      }}
    >
      <PageHeader
        title="Today, Mauli"
        subtitle="Your goal: qualified leads. 2 of 5 SQLs this quarter."
        actions={
          <>
            <ButtonLink to={routes.outboundProspect}>Find prospects</ButtonLink>
            <ButtonLink to={routes.outboundCampaigns} variant="primary">New campaign</ButtonLink>
          </>
        }
      />

      <Grid min={170} gap={12} style={{ alignItems: 'stretch' }}>
        {stats.map((s) => (
          <StatTile key={s.label} {...s} />
        ))}
      </Grid>

      <Grid min={420}>
        <SectionCard
          title="Task queue"
          aside={
            <div role="tablist" aria-label="Filter tasks" className="seg">
              {tabs.map((t) => (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className="seg__btn" onClick={() => setTab(t.key)}>
                  {t.label}
                </button>
              ))}
            </div>
          }
        >
          <ul className="plain-list" style={{ marginTop: 12 }}>
            {shown.map((x) => (
              <li key={x.title} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '12px 0', borderTop: '1px solid var(--color-divider)' }}>
                <Tag tone={typeTone[x.type]} style={{ minWidth: 72, textAlign: 'center' }}>{x.type}</Tag>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="strong" style={{ fontSize: 14 }}>{x.title}</div>
                  <div className="muted-sm">{x.sub}</div>
                </div>
                <ButtonLink to={x.to} variant={x.primary ? 'primary' : 'secondary'}>{x.cta}</ButtonLink>
              </li>
            ))}
          </ul>
        </SectionCard>

        <div className="stack" style={{ gap: 16 }}>
          <SectionCard title="New signals on your accounts">
            <ul className="plain-list stack" style={{ marginTop: 10, gap: 10, fontSize: 13 }}>
              {signals.map((s) => (
                <li key={s.account}>
                  <strong className="strong">{s.account}</strong> {s.text} · <Tag>{s.offering}</Tag>
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="CRM data health">
            <ul className="plain-list stack" style={{ marginTop: 10, gap: 8, fontSize: 13 }}>
              {health.map((h) => (
                <li key={h.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>{h.label}</span>
                  <Link href={h.to} style={{ fontWeight: 600 }}>{h.value}</Link>
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard title="Social this week">
            <p className="muted" style={{ margin: '6px 0 0' }}>
              3 posts scheduled (CEO, Govind, company page). 1 waiting on author approval.
            </p>
            <Link href={routes.contentStudio} style={{ display: 'inline-block', marginTop: 8, fontSize: 13, fontWeight: 600 }}>
              Open calendar
            </Link>
          </SectionCard>
        </div>
      </Grid>
    </PageFrame>
  );
}
