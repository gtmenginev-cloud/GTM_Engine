'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { TRIAGE_LABELS, type ReplyThread, type TriageLabel } from '@/lib/providers/approvals/types';
import { routes } from '@/lib/routes';
import { fmtDate, fmtDateTime } from './format';
import { dispatch, toast, useWs } from './store';
import { TRIAGE, TriageTag } from './triage';

export function RepliesScreen({ threads, drafts, initial }: { threads: ReplyThread[]; drafts: { id: string; body: string }[]; initial: string | null }) {
  const ws = useWs();
  const [label, setLabel] = useState<TriageLabel | 'all'>('all');
  const [current, setCurrent] = useState(initial);
  const rows = threads.filter((t) => label === 'all' || t.triage_label === label);
  const shown = rows.find((t) => t.id === current) ?? rows[0];
  const handled = (t: ReplyThread) => t.handled_at ?? ws.handled[t.id] ?? null;
  const chip = (k: TriageLabel | 'all', text: string, n: number) => <button key={k} type="button" className="ob-chip" aria-pressed={label === k} onClick={() => setLabel(k)}>{text} ({n})</button>;
  return (
    <>
      <PageHeader title="Replies" subtitle="Incoming mail with the label AI gave it. A label never answers anyone by itself." />
      <div className="ob-chips" role="group" aria-label="Label">
        {chip('all', 'All', threads.length)}
        {TRIAGE_LABELS.map((l) => chip(l, TRIAGE[l].label, threads.filter((t) => t.triage_label === l).length))}
      </div>
      {!shown ? <EmptyState title="No replies here">{label === 'all' ? 'New replies appear here after the mailbox is read.' : 'No reply has this label.'}</EmptyState> : (
        <div className="ob-inbox">
          <nav aria-label="Replies" className="card" style={{ padding: 0 }}>
            <ul className="ob-inbox__list">
              {rows.map((t) => (
                <li key={t.id}>
                  <button type="button" className="ob-inbox__item" aria-current={t.id === shown.id} onClick={() => setCurrent(t.id)}>
                    <span className="ob-inbox__line"><span className={`ob-clip${handled(t) ? '' : ' strong'}`}>{t.from_name}</span><span className="muted-sm ob-nowrap">{fmtDate(t.received_at)}</span></span>
                    <span className="ob-clip">{t.subject}</span>
                    <span className="ob-inbox__line"><TriageTag label={t.triage_label} />{handled(t) && <span className="muted-sm">Handled</span>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <Thread key={shown.id} thread={shown} handledAt={handled(shown)} draft={drafts.find((d) => d.id === shown.draft_id) ?? null} />
        </div>
      )}
    </>
  );
}

function Thread({ thread: t, handledAt, draft }: { thread: ReplyThread; handledAt: string | null; draft: { id: string; body: string } | null }) {
  const ws = useWs();
  const decision = draft ? ws.decisions[draft.id] : undefined;
  return (
    <article className="card stack" style={{ gap: 14 }} aria-labelledby={`t-${t.id}`}>
      <div>
        <h2 id={`t-${t.id}`} className="section-title">{t.subject}</h2>
        <p className="muted" style={{ margin: '4px 0 0' }}>{t.person ? `${t.person.name}, ${t.person.title} at ${t.company?.name}` : t.from_email}</p>
      </div>
      <div className="row"><TriageTag label={t.triage_label} /><span className="muted">{t.triage_reason} · confidence {t.triage_confidence}</span></div>
      {t.messages.map((m) => (
        <section key={m.id} aria-label={`${m.direction === 'in' ? 'From' : 'Sent by us'} ${m.from_name}`} className={`ob-mail${m.direction === 'in' ? ' ob-mail--in' : ''}`}>
          <p className="ob-sub">{m.direction === 'in' ? m.from_name : 'Our email (mock history)'} · {fmtDateTime(m.sent_at)}</p>
          <p className="ob-mail__body">{m.body_text}</p>
        </section>
      ))}
      {draft && (
        <section aria-label="Draft answer" className="ob-mail" style={{ borderColor: 'var(--color-primary)' }}>
          <p className="ob-sub row">Draft answer <StatusBadge status={decision ? (decision.status === 'rejected' ? 'rejected' : 'approved') : 'pending'} label={decision ? (decision.status === 'rejected' ? 'Rejected' : 'Approved, not sent') : 'Waiting for approval'} /></p>
          <p className="ob-mail__body">{decision?.body ?? draft.body}</p>
          <p style={{ margin: '10px 0 0' }}><Link href={decision ? routes.outboundApprovals : `${routes.outboundApprovals}?draft=${draft.id}`} className="ob-link">{decision ? 'Open Approvals' : 'Review this draft'}</Link></p>
        </section>
      )}
      {!draft && t.triage_label === 'escalate' && <div className="ob-notice ob-notice--warning" role="note">No draft on purpose: this one needs a person to answer.</div>}
      <div className="row">
        {t.handled_at ? <span className="muted">Handled {fmtDate(t.handled_at)}</span> : handledAt ? (
          <Button onClick={() => dispatch({ type: 'handled', id: t.id, at: null })}>Mark as not handled</Button>
        ) : (
          <Button onClick={() => { dispatch({ type: 'handled', id: t.id, at: new Date().toISOString() }); toast('Marked as handled (mock)', { undo: () => dispatch({ type: 'handled', id: t.id, at: null }) }); }}>Mark as handled</Button>
        )}
      </div>
    </article>
  );
}
