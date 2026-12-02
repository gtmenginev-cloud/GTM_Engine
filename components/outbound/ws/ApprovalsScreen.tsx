'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { Tag } from '@/components/Tag';
import type { DraftWithChecks } from '@/lib/outbound/workspace/loaders';
import { ApprovalCard } from './ApprovalCard';
import { fmtDateTime } from './format';
import { dispatch, useWs } from './store';

type View = 'all' | 'email' | 'reply' | 'decided';

export function ApprovalsScreen({ drafts, canOperate, initial }: { drafts: DraftWithChecks[]; canOperate: boolean; initial: string | null }) {
  const { decisions } = useWs();
  const [view, setView] = useState<View>('all');
  const [current, setCurrent] = useState(initial);
  const focusNext = useRef(false);
  const pending = drafts.filter((d) => !decisions[d.id]);
  const decided = drafts.filter((d) => decisions[d.id]);
  const queue = view === 'decided' ? [] : pending.filter((d) => view === 'all' || d.kind === view);
  const shown = queue.find((d) => d.id === current) ?? queue[0];

  // After a decision, the next draft takes its place; move focus to it so keyboard users continue there.
  useEffect(() => {
    if (!focusNext.current || !shown) return;
    focusNext.current = false;
    document.getElementById(`why-${shown.id}`)?.focus();
  }, [shown]);

  const chips: [View, string][] = [['all', `All (${pending.length})`], ['email', `Emails (${pending.filter((d) => d.kind === 'email').length})`], ['reply', `Replies (${pending.filter((d) => d.kind === 'reply').length})`], ['decided', `Decided (${decided.length})`]];
  return (
    <>
      <PageHeader title="Approvals" subtitle="Drafts written by AI. Nothing leaves the company without a person's decision." />
      <div className="ob-notice ob-notice--warning" role="note">
        <strong>Sending is off here (SEND_ENABLED=false).</strong> Approving on this screen records a mock decision and never sends. This covers this screen only: the existing Inbox does not check SEND_ENABLED yet and can send for real.
      </div>
      <div className="ob-chips" role="group" aria-label="Show">{chips.map(([k, l]) => <button key={k} type="button" className="ob-chip" aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}</div>

      {view === 'decided' ? (
        !decided.length ? <EmptyState title="No decisions yet">Approved and rejected drafts appear here.</EmptyState> : (
          <ul className="plain-list card">
            {decided.map((d) => {
              const x = decisions[d.id];
              return (
                <li key={d.id} className="ob-fact">
                  <span className="ob-inbox__line"><span className="strong">{d.kind === 'reply' ? 'Reply' : 'Email'} to {d.person.name}, {d.company.name}</span><span className="row"><StatusBadge status={x.status === 'rejected' ? 'rejected' : 'approved'} label={x.status === 'rejected' ? 'Rejected' : x.edited ? 'Edited, approved, not sent' : 'Approved, not sent'} /><Button size="sm" aria-label={`Undo the decision on ${d.person.name}`} onClick={() => dispatch({ type: 'undecide', id: d.id })}>Undo</Button></span></span>
                  <span className="muted">{fmtDateTime(x.at)}{x.reason && ` · Reason: ${x.reason}`}</span>
                </li>
              );
            })}
          </ul>
        )
      ) : !shown ? <EmptyState title="The queue is empty">New drafts appear here when the AI has written them.</EmptyState> : (
        <div className="ob-inbox">
          <nav aria-label="Drafts" className="card" style={{ padding: 0 }}>
            <ul className="ob-inbox__list">
              {queue.map((d) => {
                const fails = d.checks.filter((c) => c.result === 'fail').length;
                return (
                  <li key={d.id}>
                    <button type="button" className="ob-inbox__item" aria-current={d.id === shown.id} onClick={() => setCurrent(d.id)}>
                      <span className="ob-inbox__line"><span className="strong ob-clip">{d.person.name}</span>{fails ? <Tag tone="danger">{fails} failed</Tag> : <Tag tone="success">Passed</Tag>}</span>
                      <span className="muted-sm ob-clip">{d.kind === 'reply' ? 'Reply' : 'Email'} · {d.company.name}</span>
                      <span className="ob-clip">{d.draft_subject}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <ApprovalCard key={shown.id} draft={shown} canOperate={canOperate} onDecided={() => { focusNext.current = true; }} />
        </div>
      )}
    </>
  );
}
