'use client';

import { useState } from 'react';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Tag } from '@/components/Tag';
import type { TaskRow } from '@/lib/outbound/workspace/types';
import { fmtDate } from './format';
import { dispatch, toast, useWs } from './store';

const KIND: Record<TaskRow['kind'], string> = { call: 'Call', linkedin: 'LinkedIn', follow_up: 'Follow-up' };

/** `today` comes from the server ("YYYY-MM-DD"), so both renders group the same way. */
export function TasksScreen({ tasks, today, canOperate }: { tasks: TaskRow[]; today: string; canOperate: boolean }) {
  const ws = useWs();
  const [kind, setKind] = useState<TaskRow['kind'] | 'all'>('all');
  const rows = tasks.map((t) => ({ ...t, status: ws.tasks[t.id]?.status ?? t.status, here: Boolean(ws.tasks[t.id]) })).filter((t) => kind === 'all' || t.kind === kind);
  const open = rows.filter((t) => t.status === 'scheduled');
  const day = (t: TaskRow) => t.due_at.slice(0, 10);
  const groups: [string, typeof rows][] = [['Overdue', open.filter((t) => day(t) < today)], ['Today', open.filter((t) => day(t) === today)], ['Later', open.filter((t) => day(t) > today)], ['Done', rows.filter((t) => t.status !== 'scheduled')]];
  const set = (t: TaskRow, status: 'completed' | 'skipped') => {
    dispatch({ type: 'task', id: t.id, status, at: new Date().toISOString() });
    toast(`${status === 'completed' ? 'Completed' : 'Skipped'}: ${t.title} (mock)`, { undo: () => dispatch({ type: 'task', id: t.id, status: 'scheduled', at: '' }) });
  };
  const copy = (t: TaskRow) => navigator.clipboard.writeText(t.note ?? '').then(() => toast('Note copied'), () => toast('The browser did not allow copying. Select the text instead.', { tone: 'error' }));
  const left = (k: TaskRow['kind'] | 'all') => tasks.filter((t) => (k === 'all' || t.kind === k) && (ws.tasks[t.id]?.status ?? t.status) === 'scheduled').length;
  return (
    <>
      <PageHeader title="Tasks" subtitle="Calls, LinkedIn steps and follow-ups. A person does each one: LinkedIn is never automated." />
      <div className="ob-chips" role="group" aria-label="Kind of task">{(['all', 'call', 'linkedin', 'follow_up'] as const).map((k) => <button key={k} type="button" className="ob-chip" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : KIND[k]} ({left(k)})</button>)}</div>
      {!open.length && <EmptyState title="No open tasks">Everything here is done.</EmptyState>}
      {groups.filter(([, list]) => list.length).map(([name, list]) => (
        <SectionCard key={name} title={`${name} (${list.length})`}>
          <ul className="plain-list" style={{ marginTop: 8 }}>
            {list.map((t) => (
              <li key={t.id} className="ob-fact">
                <span className="ob-inbox__line" style={{ flexWrap: 'wrap' }}>
                  <span className="row"><Tag tone="neutral">{KIND[t.kind]}</Tag><span className="strong">{t.title}</span>{t.priority === 'high' && t.status === 'scheduled' && <Tag tone="warning">High priority</Tag>}</span>
                  <span className="row">
                    {t.status === 'scheduled' ? (
                      <>
                        {t.kind === 'linkedin' && <><Button size="sm" aria-label={`Copy note: ${t.title}`} onClick={() => copy(t)}>Copy note</Button>{t.linkedin_url && <a className="btn btn--secondary btn--sm" href={t.linkedin_url} target="_blank" rel="noopener noreferrer" aria-label={`Open profile: ${t.person} (opens in a new tab)`}>Open profile</a>}</>}
                        <Button size="sm" variant="soft" disabled={!canOperate} aria-label={`Complete: ${t.title}`} onClick={() => set(t, 'completed')}>Complete</Button>
                        <Button size="sm" disabled={!canOperate} aria-label={`Skip: ${t.title}`} onClick={() => set(t, 'skipped')}>Skip</Button>
                      </>
                    ) : (
                      <><StatusBadge status={t.status === 'completed' ? 'done' : 'stopped'} label={t.status === 'completed' ? 'Completed' : 'Skipped'} />{t.here && <Button size="sm" aria-label={`Undo: ${t.title}`} onClick={() => dispatch({ type: 'task', id: t.id, status: 'scheduled', at: '' })}>Undo</Button>}</>
                    )}
                  </span>
                </span>
                {t.note && <span>{t.note}</span>}
                <span className="ob-fact__meta"><span style={name === 'Overdue' ? { color: 'var(--color-danger)', fontWeight: 600 } : undefined}>Due {fmtDate(t.due_at)}</span><span>{[t.person, t.company].filter(Boolean).join(', ')}</span></span>
              </li>
            ))}
          </ul>
        </SectionCard>
      ))}
    </>
  );
}
