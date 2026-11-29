'use client';

import Link from 'next/link';
import { Button, ButtonLink } from '@/components/Button';
import { Grid } from '@/components/Grid';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatTile } from '@/components/StatTile';
import { Tag, type Tone } from '@/components/Tag';
import { StaticNotice } from '@/components/StaticNotice';
import { PageFrame } from '@/components/shell/PageFrame';
import { routes } from '@/lib/routes';

const stages = [
  { name: 'Briefs', n: '6', note: '2 from AI-search gaps' },
  { name: 'Waiting on SME', n: '3', note: '1 overdue', warn: true },
  { name: 'Drafting', n: '2', note: 'by AI writer' },
  { name: 'Guard check', n: '1', note: 'em dash removed' },
  { name: 'Author approval', n: '4', note: '2 over 2 days', warn: true },
  { name: 'Scheduled', n: '5', note: 'next: Tue 10:00' },
];

const aiEngines = [
  { name: 'ChatGPT', pct: 24 },
  { name: 'Google AI Mode', pct: 18 },
  { name: 'Perplexity', pct: 26 },
  { name: 'Gemini', pct: 16 },
];

type PageTag = 'Fix' | 'Refresh' | 'New';
const pageTone: Record<PageTag, Tone> = { Fix: 'danger', Refresh: 'warning', New: 'primary' };
const pages: { page: string; issue: string; tag: PageTag }[] = [
  { page: 'Homepage', issue: 'Still says "Your Partner for AI Adoption" (pre-V4 story)', tag: 'Fix' },
  { page: 'Quality Engineering service page', issue: 'Lost 6 positions for "AI test automation services"', tag: 'Refresh' },
  { page: 'OutSystems migration page', issue: 'Top converter; add schema and an FAQ for AI answers', tag: 'Refresh' },
  { page: 'Six AI-powered studios section', issue: 'Studios no longer exist as delivery units', tag: 'Fix' },
  { page: 'Forward-Deployed Engineering (Family B)', issue: 'No page exists', tag: 'New' },
];

const experts = [
  { title: 'Govind · Why testing is now the bottleneck', sub: 'Voice note requested 5 days ago', action: 'nudge' },
  { title: 'Principal Architect · Data-parity bugs in low-code exits', sub: 'Draft ready, waiting on approval', action: 'open' },
  { title: 'Aftab · CEO post on AI slop', sub: 'Approval page sent yesterday', action: 'nudge' },
] as const;

const designRequests: { title: string; sub: string; status: string; tone: Tone }[] = [
  { title: 'Low-code exit blueprint, 4-page PDF', sub: 'Designer · due Wed', status: 'In progress', tone: 'primary' },
  { title: 'Comparison page hero and table', sub: 'Designer · due Fri', status: 'Not started', tone: 'neutral' },
  { title: 'Carousel: 3 QA metrics from Justo', sub: 'Designer · done', status: 'Done', tone: 'success' },
];

function RowText({ title, sub }: { title: string; sub: string }) {
  return (
    <div>
      <div className="strong">{title}</div>
      <div className="muted-sm">{sub}</div>
    </div>
  );
}

export function HomeContent() {
  return (
    <PageFrame
      active="home"
      home={routes.homeContent}
      person="Sanket"
      role="Content and search"
      ask={{
        context: 'Content and search',
        question: 'Which proof items have we never used in content?',
        answer:
          'Six active proof items have no content yet. The strongest: a security software company (security compliance restored in 3 weeks, anonymized) and a workplace research company result (2,341 tables to 410 governed entities, named with approval).',
      }}
    >
      <StaticNotice what="This Home" />
      <PageHeader
        title="Content and search, Sanket"
        subtitle="7 of 12 posts shipped this month · AI visibility 21% across 50 tracked prompts"
        actions={<ButtonLink to={routes.contentStudio} variant="primary">New brief</ButtonLink>}
      />

      <SectionCard title="My content pipeline">
        <Grid min={130} gap={10} style={{ marginTop: 12, alignItems: 'stretch' }}>
          {stages.map((s) => (
            <StatTile key={s.name} variant="muted" valueSize={22} label={s.name} value={s.n} note={s.note} warn={s.warn} to={routes.contentStudio} />
          ))}
        </Grid>
      </SectionCard>

      <Grid min={380}>
        <SectionCard
          title="AI visibility"
          aside={<span className="muted-sm">from Semrush · updated today</span>}
          subtitle="Share of tracked prompts where Indexnine is cited, by engine"
        >
          <div className="stack" style={{ gap: 10, fontSize: 13, marginTop: 12 }}>
            {aiEngines.map((e) => (
              <div key={e.name} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 44px', gap: 10, alignItems: 'center' }}>
                <span>{e.name}</span>
                <div className="track" style={{ height: 16 }}>
                  <div style={{ width: `${e.pct}%`, height: 16, background: 'var(--color-primary)', borderRadius: 4 }} />
                </div>
                <span className="strong" style={{ textAlign: 'right' }}>{e.pct}%</span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14, padding: 12, borderRadius: 'var(--radius-md)', background: 'var(--color-warning-soft)', fontSize: 13, lineHeight: '19px' }}>
            <strong style={{ color: 'var(--color-warning)' }}>Gap:</strong> "best partner to migrate 100+ OutSystems apps to
            cloud-native" cites 2 competitors, not us.{' '}
            <Link href={routes.contentStudio} style={{ fontWeight: 600 }}>Create brief</Link>
          </div>
        </SectionCard>

        <SectionCard title="SEO and pages to fix" aside={<span className="muted-sm">from Semrush and GA4</span>}>
          <div style={{ marginTop: 8 }}>
            {pages.map((p) => (
              <div key={p.page} className="list-row list-row--tight">
                <RowText title={p.page} sub={p.issue} />
                <Tag tone={pageTone[p.tag]}>{p.tag}</Tag>
              </div>
            ))}
          </div>
        </SectionCard>
      </Grid>

      <Grid min={380}>
        <SectionCard title="Waiting on experts">
          <div style={{ marginTop: 8 }}>
            {experts.map((x) => (
              <div key={x.title} className="list-row list-row--tight">
                <RowText title={x.title} sub={x.sub} />
                {x.action === 'open' ? <ButtonLink to={routes.contentStudio}>Open</ButtonLink> : <Button>Nudge</Button>}
              </div>
            ))}
          </div>
        </SectionCard>
        <SectionCard title="Design requests">
          <div style={{ marginTop: 8 }}>
            {designRequests.map((d) => (
              <div key={d.title} className="list-row list-row--tight">
                <RowText title={d.title} sub={d.sub} />
                <Tag tone={d.tone}>{d.status}</Tag>
              </div>
            ))}
          </div>
        </SectionCard>
      </Grid>
    </PageFrame>
  );
}
