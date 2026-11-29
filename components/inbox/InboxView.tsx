'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { StatusBadge } from '@/components/StatusBadge';
import { approveDraft, editDraft, nudgeApprover, rejectDraft, simulateReply } from '@/lib/actions/inbox';
import { GUARD_LABEL, type GuardName } from '@/lib/guards/types';
import type { InboxItem } from '@/lib/inbox/load';
import { accountPath } from '@/lib/routes';
import '@/components/screens/Inbox.css';

const isOpen = (i: InboxItem) => i.status === 'pending_approval';

export function InboxView({ items, selected, mockMail, testMailbox }: { items: InboxItem[]; selected: string | null; mockMail: boolean; testMailbox: string | null }) {
  const [tab, setTab] = useState<'mine' | 'others' | 'done'>('mine');
  const lists = useMemo(() => ({
    mine: items.filter((i) => isOpen(i) && i.mine),
    others: items.filter((i) => isOpen(i) && !i.mine),
    done: items.filter((i) => !isOpen(i)),
  }), [items]);
  const shown = lists[tab];
  const [pick, setPick] = useState<string | null>(selected ?? shown[0]?.artifactId ?? null);
  const sel = items.find((i) => i.artifactId === pick) ?? shown[0] ?? null;
  const groups = useMemo(() => {
    const m = new Map<string, InboxItem[]>();
    for (const i of shown) m.set(i.cohort, [...(m.get(i.cohort) ?? []), i]);
    return [...m.entries()];
  }, [shown]);
  const router = useRouter();
  const activeSend = items.some((i) => i.touch?.status === 'queued');
  useEffect(() => {
    if (!activeSend) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [activeSend, router]);

  return (
    <>
      <section aria-label="Inbox items" className="inbox__list">
        <div style={{ padding: '16px 14px 8px' }}>
          <h1 style={{ font: '700 20px var(--font-display)', margin: '0 0 10px' }}>Inbox</h1>
          <div role="tablist" aria-label="Inbox filter" className="row" style={{ gap: 4 }}>
            {(['mine', 'others', 'done'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={`btn btn--sm ${tab === t ? 'btn--primary' : 'btn--secondary'}`} onClick={() => { setTab(t); setPick(lists[t][0]?.artifactId ?? null); }}>
                {t === 'mine' ? `Mine · ${lists.mine.length}` : t === 'others' ? `Waiting on others · ${lists.others.length}` : `Decided · ${lists.done.length}`}
              </button>
            ))}
          </div>
        </div>
        {!shown.length && <div className="inbox__static muted">Nothing here.</div>}
        {groups.map(([cohort, xs]) => (
          <div key={cohort}>
            <div className="inbox__group">{cohort.toUpperCase()} · {xs.length === 1 ? '1 DRAFT' : `COHORT OF ${xs.length}`}</div>
            {xs.map((d) => {
              const fails = d.guards.filter((g) => g.result === 'fail' && g.phase === 'draft');
              return (
                <button key={d.artifactId} type="button" className="inbox__item" aria-current={sel?.artifactId === d.artifactId ? 'true' : undefined} onClick={() => setPick(d.artifactId)}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong className="strong">{d.account.name}</strong>
                    <span className="muted-sm">{new Date(d.createdAt).toLocaleDateString()}</span>
                  </span>
                  <span style={{ display: 'block' }}>{d.person?.name ?? 'No contact'}{d.person?.title ? ` · ${d.person.title}` : ''}</span>
                  <span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: fails.length ? 'var(--color-danger)' : 'var(--color-success)' }}>
                    {isOpen(d) ? (fails.length ? `Blocked: ${GUARD_LABEL[fails[0].guard as GuardName] ?? fails[0].guard}` : 'All guards passed') : <StatusBadge status={d.touch?.status ?? d.status} />}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </section>
      {sel ? <Detail key={sel.artifactId + sel.version + sel.status + (sel.touch?.status ?? '')} item={sel} mockMail={mockMail} testMailbox={testMailbox} /> : <div className="inbox__detail muted">Select an item.</div>}
    </>
  );
}

function Detail({ item, mockMail, testMailbox }: { item: InboxItem; mockMail: boolean; testMailbox: string | null }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reject'>('view');
  const [subject, setSubject] = useState(item.subject);
  const [body, setBody] = useState(item.body);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();
  const draftGuards = item.guards.filter((g) => g.phase === 'draft');
  const sendGuards = item.guards.filter((g) => g.phase === 'send');
  const fails = draftGuards.filter((g) => g.result === 'fail');
  const open = isOpen(item);
  const done = (r: { ok: true } | { ok: false; error: string }, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    if (r.ok) { setMode('view'); router.refresh(); }
  };

  return (
    <section aria-label="Draft detail" className="inbox__detail">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div>
          <div className="muted-sm">{item.cohort} · version {item.version}{item.editedBy ? ` · edited by ${item.editedBy}` : ` · drafted by ${item.authorKind === 'claude' ? 'Claude' : 'the agent'}`}</div>
          <h2 className="section-title" style={{ margin: '4px 0 0' }}>
            <Link href={accountPath(item.account.id)}>{item.account.name}</Link> · {item.person?.name ?? 'No contact'}
          </h2>
          <div className="muted-sm">{item.person?.title} · {item.person?.email ?? 'no email'} · approver: {item.mine ? 'you' : item.approverName ?? 'unassigned'}</div>
        </div>
        <StatusBadge status={item.touch?.status ?? item.status} />
      </div>

      {open && (fails.length
        ? <div role="alert" className="inbox__banner inbox__banner--bad">Blocked by {fails.length} guard{fails.length > 1 ? 's' : ''}: {fails.map((f) => f.detail).join('; ')}</div>
        : <div className="inbox__banner inbox__banner--ok">All guards passed. Approving queues the send; guards run again in the second before it goes.</div>)}
      {item.touch && (
        <div className={`inbox__banner ${item.touch.status === 'sent' ? 'inbox__banner--ok' : item.touch.status === 'queued' ? '' : 'inbox__banner--bad'}`} role="status">
          {item.touch.status === 'sent' && <>Sent {item.touch.sentAt ? new Date(item.touch.sentAt).toLocaleString() : ''} to {item.touch.deliveredTo}{item.touch.deliveredTo !== item.person?.email ? ' (test mailbox; the real contact was not emailed)' : ''}{item.touch.provider === 'mock' ? '. MOCK mail provider: not delivered anywhere.' : ''}</>}
          {item.touch.status === 'queued' && 'Queued: sending after a last guard check…'}
          {(item.touch.status === 'failed' || item.touch.status === 'frozen') && <>Not sent ({item.touch.status}): {item.touch.error}</>}
        </div>
      )}

      {mode === 'edit' ? (
        <div className="card stack" style={{ gap: 8 }}>
          <label className="field">Subject<input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
          <label className="field">Body<textarea className="input" rows={12} value={body} onChange={(e) => setBody(e.target.value)} style={{ fontFamily: 'inherit' }} /></label>
          <p className="muted-sm" style={{ margin: 0 }}>Saving creates version {item.version + 1} and re-runs every guard.</p>
          <div className="row">
            <Button variant="primary" disabled={pending} onClick={() => start(async () => { const r = await editDraft({ artifactId: item.artifactId, subject, body }); done(r, r.ok && r.failed.length ? `Saved. Guards failed: ${r.failed.join('; ')}` : 'Saved. All guards passed.'); })}>{pending ? 'Checking…' : 'Save and re-check'}</Button>
            <Button onClick={() => setMode('view')}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div className="card">
          <div style={{ fontWeight: 600, color: 'var(--color-heading)' }}>Subject: {item.subject}</div>
          <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 14, margin: '10px 0 0' }}>{item.body}</pre>
        </div>
      )}

      <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="card" style={{ flex: '1 1 300px' }}>
          <h3 className="section-title" style={{ fontSize: 15 }}>Evidence</h3>
          <ul style={{ paddingLeft: 18, margin: '8px 0 0', fontSize: 13, lineHeight: '20px' }}>
            {item.evidence.map((e, i) => (
              <li key={i}>
                {e.claim} · <strong>{e.label}</strong>{e.status && e.status !== 'active' ? <> <StatusBadge status={e.status} /></> : null}
                {e.url && <> · <a href={e.url} target="_blank" rel="noopener noreferrer">source</a></>}
              </li>
            ))}
            {!item.evidence.length && <li>No citations</li>}
          </ul>
        </div>
        <div className="card" style={{ flex: '1 1 300px' }}>
          <h3 className="section-title" style={{ fontSize: 15 }}>Guards{sendGuards.length ? ' (draft · send)' : ''}</h3>
          <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', fontSize: 13, lineHeight: '20px' }}>
            {draftGuards.map((g) => {
              const s = sendGuards.find((x) => x.guard === g.guard);
              return (
                <li key={g.guard} style={{ marginBottom: 4 }}>
                  <StatusBadge status={g.result} label={g.result === 'pass' ? 'Pass' : g.result === 'warn' ? 'Note' : 'Fail'} /> {GUARD_LABEL[g.guard as GuardName] ?? g.guard}
                  {s && <> · at send <StatusBadge status={s.result} label={s.result === 'pass' ? 'Pass' : s.result === 'warn' ? 'Note' : 'Fail'} /></>}
                  <div className="muted-sm">{g.detail}</div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {item.replies.length > 0 && (
        <div className="card">
          <h3 className="section-title" style={{ fontSize: 15 }}>Replies</h3>
          {item.replies.map((r) => (
            <div key={r.id} style={{ marginTop: 8, fontSize: 13 }}>
              <StatusBadge status={r.classification ?? 'review'} label={r.classification ? `Classified: ${r.classification.replace('_', ' ')}` : 'Needs classification'} /> <span className="muted-sm">{new Date(r.receivedAt).toLocaleString()}</span>
              <blockquote className="quote" style={{ marginTop: 4 }}>{r.excerpt}</blockquote>
            </div>
          ))}
        </div>
      )}

      {msg && <div role="status" className={`tag tag--${msg.ok ? 'success' : 'danger'}`} style={{ whiteSpace: 'normal', padding: '8px 10px' }}>{msg.text}</div>}

      {open && mode !== 'edit' && (
        item.mine ? (
          mode === 'reject' ? (
            <div className="row">
              <input className="input" aria-label="Reason for rejecting" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ maxWidth: 420 }} />
              <Button variant="danger-outline" disabled={pending} onClick={() => start(async () => done(await rejectDraft(item.artifactId, reason), 'Rejected.'))}>Reject draft</Button>
              <Button onClick={() => setMode('view')}>Cancel</Button>
            </div>
          ) : (
            <div className="row">
              <Button variant="primary" disabled={pending || fails.length > 0} onClick={() => start(async () => done(await approveDraft(item.artifactId), `Approved. Sending to ${testMailbox ?? 'the test mailbox'} after the send-time check.`))}>{pending ? 'Working…' : 'Approve and send'}</Button>
              <Button onClick={() => setMode('edit')}>Edit</Button>
              <Button onClick={() => setMode('reject')}>Reject</Button>
              {fails.length > 0 && <span className="muted-sm">Fix the failed guards (edit the draft or the proof) to approve.</span>}
            </div>
          )
        ) : (
          <div className="row">
            <Button onClick={() => start(async () => done(await nudgeApprover(item.artifactId), `Nudged ${item.approverName ?? 'the approver'}.`))}>Nudge {item.approverName ?? 'approver'}</Button>
            <span className="muted-sm">Addressed to {item.approverName ?? 'someone else'}; only they or their delegate can approve.</span>
          </div>
        )
      )}

      {mockMail && item.touch?.status === 'sent' && (
        <div className="card stack" style={{ gap: 8 }}>
          <div className="muted-sm">Developer only (MOCK mail): simulate a reply. It goes through the real classifier and suppression rules.</div>
          <div className="row">
            <input className="input" aria-label="Simulated reply" value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder='e.g. "Please remove me"' style={{ maxWidth: 420 }} />
            <Button disabled={pending || !replyText} onClick={() => start(async () => { const r = await simulateReply(item.touch!.id, replyText); done(r, r.ok ? `Classified: ${r.classification ?? 'needs review'}` : ''); })}>Simulate reply</Button>
          </div>
        </div>
      )}
    </section>
  );
}
