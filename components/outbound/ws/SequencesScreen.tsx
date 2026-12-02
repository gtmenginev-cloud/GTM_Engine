'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/Button';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Tag } from '@/components/Tag';
import type { SequencePage } from '@/lib/outbound/workspace/loaders';
import { validateSteps, type UiStep } from '@/lib/outbound/workspace/steps';
import type { EnrolledRow, SequenceRow } from '@/lib/outbound/workspace/types';
import { routes, sequencePath } from '@/lib/routes';
import { DataTable } from './DataTable';
import { fmtDate, pct, plural } from './format';
import { SequenceStepEditor } from './SequenceStepEditor';
import { dispatch, toast, useWs } from './store';

export function SequencesScreen({ rows }: { rows: SequenceRow[] }) {
  const ws = useWs();
  const steps = (s: SequenceRow) => ws.steps[s.id]?.filter((x) => x.kind !== 'wait').length ?? s.steps;
  return (
    <>
      <PageHeader title="Sequences" subtitle="Every email in a sequence waits for a person's approval. Opens and clicks are not shown: email scanners inflate them." />
      <DataTable id="sequences" caption="Sequences" rows={rows} rowId={(s) => s.id} rowName={(s) => s.name} noun={['sequence', 'sequences']} empty={{ title: 'No sequences yet', text: 'They appear here when the workspace is connected.' }} columns={[
        { key: 'name', label: 'Sequence', fixed: true, sort: (s) => s.name, render: (s) => <span className="ob-cell__row"><Link href={sequencePath(s.id)} className="strong">{s.name}</Link>{!s.active && <Tag tone="neutral">Off</Tag>}</span> },
        { key: 'steps', label: 'Steps', num: true, sort: steps, render: steps },
        { key: 'contacted', label: 'Contacted', num: true, sort: (s) => s.contacted, render: (s) => s.contacted },
        { key: 'active', label: 'Active', num: true, sort: (s) => s.active_contacts, render: (s) => <>{s.active_contacts}{ws.enrolled[s.id] && <span className="muted-sm"> + {ws.enrolled[s.id].length} added here</span>}</> },
        { key: 'replied', label: 'Replied', num: true, sort: (s) => s.replied, render: (s) => `${s.replied} (${pct(s.replied, s.delivered)})` },
        { key: 'bounced', label: 'Bounced', num: true, sort: (s) => s.bounced, render: (s) => `${s.bounced} (${pct(s.bounced, s.contacted)})` },
        { key: 'meetings', label: 'Meetings', num: true, sort: (s) => s.meetings, render: (s) => s.meetings },
        { key: 'used', label: 'Last email', optional: true, sort: (s) => s.last_used_at, render: (s) => fmtDate(s.last_used_at) },
      ]} />
    </>
  );
}

export function SequenceDetail({ data, canOperate }: { data: SequencePage; canOperate: boolean }) {
  const { sequence: s, stats } = data;
  const ws = useWs();
  const saved = ws.steps[s.id] ?? data.steps;
  const [draft, setDraft] = useState<UiStep[] | null>(null);
  const [tried, setTried] = useState(false);
  const there = new Set(data.enrolled.map((e) => e.id));
  const enrolled: EnrolledRow[] = [...(ws.enrolled[s.id] ?? []).filter((x) => !there.has(x.id)).map((x) => ({ ...x, status: 'queued', step: 1, added_at: null, note: 'Added in this browser (mock)' })), ...data.enrolled];
  const errors = draft && tried ? validateSteps(draft) : {};
  const save = () => {
    setTried(true);
    if (Object.keys(validateSteps(draft!)).length) return toast('Fix the marked steps first.', { tone: 'error' });
    dispatch({ type: 'saveSteps', sequenceId: s.id, steps: draft! });
    setDraft(null);
    toast('Steps saved in this browser (mock)');
  };
  return (
    <>
      <Link href={routes.outboundSequences} className="ob-link">← All sequences</Link>
      <PageHeader title={s.name} subtitle={`${s.active ? 'On' : 'Off'} · last email ${fmtDate(s.last_used_at)}`} />
      <dl className="card ob-kpis" style={{ margin: 0 }}>
        {([['Contacted', s.contacted, ''], ['Active', s.active_contacts, 'in the sequence now'], ['Replied', s.replied, `${pct(s.replied, s.delivered)} of delivered`], ['Bounced', s.bounced, `${pct(s.bounced, s.contacted)} of contacted`], ['Meetings', s.meetings, '']] as const).map(([l, v, n]) => <div key={l} className="ob-kpi"><dt>{l}</dt><dd>{v}<small>{n}</small></dd></div>)}
      </dl>
      <SectionCard title="Steps" aside={draft ? <span className="row"><Button size="sm" onClick={() => { setDraft(null); setTried(false); }}>Cancel</Button><Button size="sm" variant="primary" onClick={save}>Save steps</Button></span> : <Button size="sm" disabled={!canOperate} onClick={() => { setDraft(saved); setTried(false); }}>Edit steps</Button>}>
        <div style={{ marginTop: 12 }}><SequenceStepEditor steps={draft ?? saved} stats={stats} errors={errors} onChange={draft ? setDraft : undefined} /></div>
      </SectionCard>
      <DataTable id="enrolled" caption="Enrolled contacts" picker={false} rows={enrolled} rowId={(e) => e.id} rowName={(e) => e.name} noun={['enrolled contact', 'enrolled contacts']} empty={{ title: 'Nobody is enrolled', text: <>Select people on the <Link href={routes.outboundPeople}>People</Link> screen and choose Add to sequence.</> }} columns={[
        { key: 'name', label: 'Name', fixed: true, sort: (e) => e.name, render: (e) => <span className="ob-cell"><span className="strong">{e.name}</span><span className="muted-sm">{e.sub}</span></span> },
        { key: 'company', label: 'Company', fixed: true, sort: (e) => e.company, render: (e) => e.company ?? '–' },
        { key: 'status', label: 'Status', fixed: true, sort: (e) => e.status, render: (e) => <StatusBadge status={e.status} /> },
        { key: 'step', label: 'At step', fixed: true, num: true, sort: (e) => e.step, render: (e) => (e.status === 'finished' || e.status === 'bounced' ? '–' : e.step ?? '–') },
        { key: 'added', label: 'Added', fixed: true, sort: (e) => e.added_at, render: (e) => fmtDate(e.added_at) },
        { key: 'note', label: 'Why it stopped', fixed: true, render: (e) => e.note ?? '–' },
      ]} />
      <p className="muted" style={{ margin: 0 }}>{plural(Object.keys(stats).length, 'step')} with stats. “Waiting here” counts people whose next step this is; “done” counts people past it.</p>
    </>
  );
}
