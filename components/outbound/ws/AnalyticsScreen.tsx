'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Grid } from '@/components/Grid';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { countDrafts, withDecisions } from '@/lib/outbound/workspace/analytics';
import type { AnalyticsData } from '@/lib/outbound/workspace/loaders';
import { weekStart } from '@/lib/providers/apollo/week';
import { Columns, OUTCOME_SERIES, type ChartRow } from './charts';
import { fmtDate, pct } from './format';
import { useWs } from './store';

const MINI = [['sent', 'Emails sent'], ['replies', 'Replies'], ['meetings', 'Meetings']] as const;

export function AnalyticsScreen({ data: d, range, sequenceId }: { data: AnalyticsData; range: 30 | 90; sequenceId: string | null }) {
  const ws = useWs();
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [table, setTable] = useState(false);
  const records = withDecisions(d.records, ws.decisions);
  const c = countDrafts(records);
  const sum = (k: 'sent' | 'replies' | 'bounced' | 'meetings') => d.byWeek.reduce((n, w) => n + w[k], 0);
  const rows: ChartRow[] = d.weeks.map((week) => {
    const mine = countDrafts(records.filter((r) => weekStart(r.at) === week));
    const o = d.byWeek.find((w) => w.key === week);
    return { week, approved: mine.approved, edited: mine.edited, rejected: mine.rejected, pending: mine.pending, sent: o?.sent ?? 0, replies: o?.replies ?? 0, meetings: o?.meetings ?? 0 };
  });
  const decided = c.made - c.pending;
  const go = (r: number, s: string | null) => start(() => router.replace(`${path}?range=${r}${s ? `&sequence=${s}` : ''}`, { scroll: false }));
  const kpis: [string, number, string][] = [
    ['Drafts made', c.made, `${c.pending} waiting`], ['Approved, no edits', c.approved, `${pct(c.approved, decided)} of decided`], ['Edited', c.edited, pct(c.edited, decided)], ['Rejected', c.rejected, pct(c.rejected, decided)],
    ['Sent', sum('sent'), `${sum('bounced')} bounced`], ['Replies', sum('replies'), `${pct(sum('replies'), sum('sent'))} of sent`], ['Meetings', sum('meetings'), ''],
  ];
  return (
    <>
      <PageHeader title="Analytics" subtitle="What happened to the drafts, and what came back. Mock history: no email was sent." />
      <div className="row" role="group" aria-label="Filters">
        {([30, 90] as const).map((r) => <button key={r} type="button" className="ob-chip" aria-pressed={range === r} onClick={() => go(r, sequenceId)}>{r === 30 ? 'Last 30 days' : 'Last 3 months'}</button>)}
        <select className="input" style={{ width: 'auto', maxWidth: '100%' }} aria-label="Sequence" value={sequenceId ?? ''} onChange={(e) => go(range, e.target.value || null)}>
          <option value="">All sequences and replies</option>
          {d.sequences.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <span className="muted" role="status">{pending ? 'Updating…' : ''}</span>
        <span style={{ marginLeft: 'auto' }}><Button size="sm" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show charts' : 'Show as table'}</Button></span>
      </div>
      <dl className="card ob-kpis" style={{ margin: 0 }}>{kpis.map(([l, v, n]) => <div key={l} className="ob-kpi"><dt>{l}</dt><dd>{v}<small>{n}</small></dd></div>)}</dl>
      {!c.made && !sum('sent') ? <EmptyState title="Nothing in this period">Pick a longer period or another sequence.</EmptyState> : table ? (
        <SectionCard title="By week">
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table className="table">
              <thead><tr><th scope="col">Week of</th>{['Approved', 'Edited', 'Rejected', 'Waiting', 'Sent', 'Replies', 'Meetings'].map((h) => <th key={h} scope="col" className="ob-num">{h}</th>)}</tr></thead>
              <tbody>{rows.map((r) => <tr key={r.week}><td>{fmtDate(r.week)}</td>{['approved', 'edited', 'rejected', 'pending', 'sent', 'replies', 'meetings'].map((k) => <td key={k} className="ob-num">{r[k]}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </SectionCard>
      ) : (
        <>
          <SectionCard title="Decided drafts by week" subtitle="By the week of the decision. Drafts still waiting are not in the columns."><div style={{ marginTop: 12 }}><Columns rows={rows} series={OUTCOME_SERIES} label="Decided drafts by week" /></div></SectionCard>
          <Grid min={260}>{MINI.map(([key, label]) => <SectionCard key={key} title={label}><Columns rows={rows} series={[{ key, label, color: 'var(--viz-1)' }]} height={70} mini label={`${label} by week`} /></SectionCard>)}</Grid>
        </>
      )}
      <SectionCard title="By sequence">
        <div className="table-wrap" style={{ marginTop: 8 }}>
          <table className="table">
            <thead><tr><th scope="col">Sequence</th>{['Drafts', 'Approved, no edits', 'Edited', 'Rejected', 'Sent', 'Replies', 'Meetings'].map((h) => <th key={h} scope="col" className="ob-num">{h}</th>)}</tr></thead>
            <tbody>
              {[...d.sequences.filter((s) => !sequenceId || s.id === sequenceId), ...(sequenceId ? [] : [{ id: null, name: 'Reply drafts' }])].map((s) => {
                const m = countDrafts(records.filter((r) => r.sequence_id === s.id));
                const o = d.bySequence.find((x) => x.key === s.id);
                return <tr key={s.id ?? 'replies'}><td className="strong">{s.name}</td>{[m.made, m.approved, m.edited, m.rejected, o?.sent ?? 0, o?.replies ?? 0, o?.meetings ?? 0].map((v, i) => <td key={i} className="ob-num">{v}</td>)}</tr>;
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </>
  );
}
