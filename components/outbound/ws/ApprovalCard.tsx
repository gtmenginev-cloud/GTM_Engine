'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { ConfidenceIndicator } from '@/components/ConfidenceIndicator';
import { Tag } from '@/components/Tag';
import { approveDraft, recheckDraft } from '@/lib/actions/outbound-workspace';
import type { DraftWithChecks } from '@/lib/outbound/workspace/loaders';
import { GateResultList, SourceLink } from './bits';
import { fmtDate, fmtDateTime } from './format';
import { TriageTag } from './triage';
import { dispatch, toast } from './store';

export const SEND_OFF = 'Nothing was sent: sending is disabled (SEND_ENABLED=false).';

/** One AI draft with everything needed to decide. Approve never sends: it records the decision in mock state. */
export function ApprovalCard({ draft: d, canOperate, onDecided }: { draft: DraftWithChecks; canOperate: boolean; onDecided: () => void }) {
  const [mode, setMode] = useState<'read' | 'edit' | 'reject'>('read');
  const [subject, setSubject] = useState(d.draft_subject);
  const [body, setBody] = useState(d.draft_body);
  // Checks of the edited text. The original text uses the server's checks from the page.
  const [edited, setEdited] = useState<DraftWithChecks['checks'] | null>(null);
  const [busy, start] = useTransition();
  const checks = edited ?? d.checks;
  const fails = checks.filter((c) => c.result === 'fail').length;
  const changed = subject !== d.draft_subject || body !== d.draft_body;

  const recheck = () => start(async () => {
    const r = await recheckDraft(d.id, subject, body);
    if (r.ok) setEdited(r.data); else toast(r.error, { tone: 'error' });
  });
  const approve = () => start(async () => {
    const r = await approveDraft(d.id, subject, body);
    if (!r.ok) {
      const again = await recheckDraft(d.id, subject, body);
      if (again.ok) setEdited(again.data);
      return toast(r.error, { tone: 'error' });
    }
    dispatch({ type: 'decide', id: d.id, decision: { status: 'approved_not_sent', edited: changed, subject, body, reason: null, at: new Date().toISOString() } });
    toast(`Approved${changed ? ' with your edits' : ''}. ${SEND_OFF}`, { undo: () => dispatch({ type: 'undecide', id: d.id }) });
    onDecided();
  });
  const reject = (reason: string) => {
    dispatch({ type: 'decide', id: d.id, decision: { status: 'rejected', edited: false, subject: d.draft_subject, body: d.draft_body, reason, at: new Date().toISOString() } });
    toast(`Rejected the draft to ${d.person.name}.`, { undo: () => dispatch({ type: 'undecide', id: d.id }) });
    onDecided();
  };
  const cancel = () => { setMode('read'); setSubject(d.draft_subject); setBody(d.draft_body); setEdited(null); };
  const text = (
    <div className="ob-mail">
      <dl className="ob-mail__head">
        <dt>To</dt><dd>{d.person.name} &lt;{d.recipient}&gt;</dd>
        <dt>Subject</dt><dd>{mode === 'edit' ? <input className="input" aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} /> : subject}</dd>
      </dl>
      {mode === 'edit' ? <textarea className="input" aria-label="Body" value={body} onChange={(e) => setBody(e.target.value)} /> : <p className="ob-mail__body">{body}</p>}
    </div>
  );

  return (
    <article className="card ob-approval" aria-labelledby={`why-${d.id}`}>
      <p id={`why-${d.id}`} className="ob-approval__why" tabIndex={-1}>
        I drafted this {d.kind === 'reply' ? 'reply' : 'email'} to <strong>{d.person.name}</strong> at <strong>{d.company.name}</strong> because {d.reason}.
      </p>
      <div className="row">
        <Tag tone="neutral">{d.person.title}</Tag>
        {d.sequence && <Tag tone="neutral">{d.sequence.name} · step {d.sequence.step}</Tag>}
        {d.triage_label && <><TriageTag label={d.triage_label} /><span className="muted">{d.triage_reason}</span></>}
      </div>

      {d.original ? (
        <div className="ob-approval__cols">
          <section aria-label="Original email">
            <h3 className="ob-sub">Their email</h3>
            <div className="ob-mail ob-mail--in">
              <dl className="ob-mail__head"><dt>From</dt><dd>{d.original.from_name} &lt;{d.original.from_email}&gt;</dd><dt>Received</dt><dd>{fmtDateTime(d.original.sent_at)}</dd></dl>
              <p className="ob-mail__body">{d.original.body_text}</p>
            </div>
          </section>
          <section aria-label="Draft reply"><h3 className="ob-sub">Draft reply</h3>{text}</section>
        </div>
      ) : text}

      <div className="ob-approval__cols">
        <section aria-label="Cited sources">
          <h3 className="ob-sub">Cited sources ({d.sources.length})</h3>
          <ul className="ob-cites">
            {d.sources.map((s) => <li key={s.key}><span className="ob-key">{s.key}</span> {s.label}: {s.claim} {s.source_url && <SourceLink url={s.source_url} />}{s.fetched_at && <span className="muted-sm"> {s.key === 'M1' ? 'received' : 'fetched'} {fmtDate(s.fetched_at)}</span>}</li>)}
            {!d.sources.length && <li className="muted">None</li>}
          </ul>
          <p className="muted-sm" style={{ margin: '10px 0 0' }}>Model: {d.model} · drafted {fmtDateTime(d.created_at)} · <ConfidenceIndicator value={d.confidence} /></p>
        </section>
        <section aria-label="Rules gate">
          <h3 className="ob-sub" role="status">{busy ? 'Checking…' : fails ? `Rules gate: ${fails} of ${checks.length} failed` : `Rules gate: all ${checks.length} checks passed`}{edited && !busy && ' (edited text)'}</h3>
          <GateResultList checks={checks} />
        </section>
      </div>

      {mode === 'reject' ? (
        <form className="stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); const r = String(new FormData(e.currentTarget).get('reason') ?? '').trim(); if (r) reject(r); }}>
          <label className="field">Why is this draft rejected? The reason is needed.<textarea name="reason" className="input" rows={2} required autoFocus maxLength={500} /></label>
          <div className="row"><Button type="submit" variant="danger-outline">Reject draft</Button><Button onClick={cancel}>Cancel</Button></div>
        </form>
      ) : (
        <div className="row">
          {mode === 'edit' ? (
            <>
              <Button variant="primary" disabled={busy || !changed} onClick={approve}>Approve edited draft</Button>
              <Button disabled={busy || !changed} onClick={recheck}>Check the rules again</Button>
              <Button disabled={busy} onClick={cancel}>Cancel</Button>
            </>
          ) : (
            <>
              <Button variant="primary" disabled={busy || !canOperate || fails > 0} onClick={approve}>Approve</Button>
              <Button disabled={busy || !canOperate} onClick={() => setMode('edit')}>Edit then approve</Button>
              <Button variant="danger-outline" disabled={busy || !canOperate} onClick={() => setMode('reject')}>Reject</Button>
            </>
          )}
          <span className="muted">{!canOperate ? 'Your role can read drafts but not decide.' : mode === 'read' && fails ? 'Approve is off until the failed check is fixed. Edit the draft or reject it.' : 'Approving does not send.'}</span>
        </div>
      )}
    </article>
  );
}
