'use client';

import Link from 'next/link';
import { Grid } from '@/components/Grid';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatTile } from '@/components/StatTile';
import { Tag } from '@/components/Tag';
import type { loadHome } from '@/lib/outbound/workspace/loaders';
import { routes, sequencePath, workspaceCompanyPath } from '@/lib/routes';
import { SourceLink } from './bits';
import { fmtDate, fmtMoney, pct, plural } from './format';
import { useWs } from './store';

type Home = Awaited<ReturnType<typeof loadHome>>;

export function HomeScreen({ data: d }: { data: Home }) {
  const ws = useWs();
  const pending = d.approvals.filter((a) => !ws.decisions[a.id]);
  const researched = new Set([...d.companies.researched, ...Object.keys(ws.research)].filter((id) => d.openCompanyIds.includes(id))).size;
  const sum = (k: 'active_contacts' | 'replied' | 'meetings') => d.sequences.reduce((n, s) => n + s[k], 0);
  const waiting = d.threads.filter((t) => !t.handled_at && !ws.handled[t.id] && (t.triage_label === 'needs_reply' || t.triage_label === 'escalate')).length;
  return (
    <>
      <PageHeader title="Home" subtitle="What needs you today, and how outbound is doing." />
      <Grid min={150} gap={12}>
        <StatTile label="Open companies" value={String(d.companies.open)} note={`${d.companies.blocked} more are blocked`} to={routes.outboundCompanies} />
        <StatTile label="Researched" value={String(researched)} note={`of ${plural(d.companies.open, 'open company', 'open companies')}`} to={`${routes.outboundCompanies}?researched=1`} />
        <StatTile label="In sequence" value={String(sum('active_contacts'))} note="people active now" to={routes.outboundSequences} />
        <StatTile label="Replies" value={String(sum('replied'))} note={`${waiting} waiting for an answer`} to={routes.outboundReplies} />
        <StatTile label="Meetings" value={String(sum('meetings'))} note="from sequences" to={routes.outboundAnalytics} />
        <StatTile label="Open deals" value={fmtMoney(d.deals.amount)} note={plural(d.deals.count, 'deal')} to={routes.crmPipeline} />
      </Grid>
      <Grid min={400}>
        <SectionCard title={`Waiting for approval (${pending.length})`} aside={<Link href={routes.outboundApprovals} className="ob-link">Review all</Link>}>
          {!pending.length && <p className="muted">Nothing is waiting. New drafts appear here.</p>}
          <ul className="plain-list" style={{ marginTop: 8 }}>
            {pending.slice(0, 3).map((a) => {
              const fails = a.checks.filter((c) => c.result === 'fail').length;
              return (
                <li key={a.id} className="ob-fact">
                  <span className="ob-inbox__line"><Link href={`${routes.outboundApprovals}?draft=${a.id}`} className="strong">{a.kind === 'reply' ? 'Reply' : 'Email'} to {a.person.name}</Link><Tag tone={fails ? 'danger' : 'success'}>{fails ? `${fails} check failed` : 'Checks passed'}</Tag></span>
                  <span className="muted">{a.company.name}: {a.reason}</span>
                </li>
              );
            })}
          </ul>
        </SectionCard>
        <SectionCard title="New signals" subtitle="Jobs and news from the last 30 days that passed the rules gate">
          {!d.signals.length && <p className="muted">No new signals. Run research on a company to find some.</p>}
          <ul className="plain-list" style={{ marginTop: 8 }}>
            {d.signals.map((s) => (
              <li key={s.id} className="ob-fact">
                <span><Link href={workspaceCompanyPath(s.organization_id, 'research')} className="strong">{s.company}</Link> · {s.kind === 'job' ? 'Hiring: ' : ''}{s.title}</span>
                <span className="ob-fact__meta"><span>{fmtDate(s.published_at)}</span><SourceLink url={s.source_url} /></span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </Grid>
      <SectionCard title="Sequence performance" aside={<Link href={routes.outboundAnalytics} className="ob-link">Analytics</Link>}>
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table className="table">
            <thead><tr><th scope="col">Sequence</th><th scope="col" className="ob-num">Contacted</th><th scope="col" className="ob-num">Active</th><th scope="col" className="ob-num">Replied</th><th scope="col" className="ob-num">Reply rate</th><th scope="col" className="ob-num">Bounced</th><th scope="col" className="ob-num">Meetings</th></tr></thead>
            <tbody>
              {d.sequences.map((s) => (
                <tr key={s.id}><td><Link href={sequencePath(s.id)} className="strong">{s.name}</Link>{!s.active && <> <Tag tone="neutral">Off</Tag></>}</td><td className="ob-num">{s.contacted}</td><td className="ob-num">{s.active_contacts}</td><td className="ob-num">{s.replied}</td><td className="ob-num">{pct(s.replied, s.delivered)}</td><td className="ob-num">{s.bounced}</td><td className="ob-num">{s.meetings}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </>
  );
}
