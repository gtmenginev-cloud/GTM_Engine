'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button } from '@/components/Button';
import { ask, type AskUpdates } from '@/lib/actions/ask';
import { createAskDraft } from '@/lib/actions/ask-drafts';
import { SUMMARY_QUESTION, type AskInput, type Source } from '@/lib/ask/core';
import type { DraftProposal } from '@/lib/ask/drafts';
import './AskPanel.css';

export type AskContent = {
  /** What the user is looking at; Ask uses it as context. */
  context: string;
  /** A suggested question for this screen. */
  question: string;
  answer?: string;
  sources?: string[];
  actions?: string[];
};

/** One question and its answer. Kept in Shell state so the conversation survives closing the panel. */
export type AskTurn = { id: number; question: string; shown: string; answer?: string; used?: Source[]; read?: Source[]; notes?: string[]; error?: string; drafts?: DraftProposal[]; draftResults?: Record<number, DraftResult> };
type DraftResult = { href: string; recipient: string; guardsRun: number; guardsFailed: string[]; remainingToday: number };

/**
 * A proposed draft (D51). Ask created nothing: only the button below adds it to the Inbox, through the normal drafting
 * pipeline (guards at draft time, pending approval). Sending still needs a human approval in the Inbox and the guards again.
 */
function DraftCard({ d, done, onDone }: { d: DraftProposal; done?: DraftResult; onDone: (r: DraftResult) => void }) {
  const [campaignId, setCampaignId] = useState(d.campaignId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    if (busy || done || !campaignId) return;
    setBusy(true);
    setError(null);
    try {
      const r = await createAskDraft({ personId: d.personId, campaignId, replyToEmailId: d.replyTo?.id, subject: d.subject, body: d.body, reason: d.reason });
      if (r.ok) onDone(r);
      else setError(r.error);
    } catch {
      setError('The draft could not be sent to the Inbox. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="ask__draft" aria-label="Draft email">
      <div className="ask__label">Draft email · not sent</div>
      <div className="muted-sm"><strong>To:</strong> {d.recipientLabel}</div>
      {d.replyTo && <div className="muted-sm"><strong>Replying to:</strong> {d.replyTo.subject}</div>}
      <label className="muted-sm">
        <strong>Campaign:</strong>{' '}
        <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} disabled={!!done} aria-label="Campaign for this draft">
          <option value="">Choose a campaign…</option>
          {d.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <div className="ask__draftsubject">{d.subject}</div>
      <div className="ask__draftbody">{d.body}</div>
      {done ? (
        <div role="status" className="muted-sm">
          Added to the Inbox for approval ({done.guardsRun} guards run{done.guardsFailed.length ? `, ${done.guardsFailed.length} failed: ${done.guardsFailed.join('; ')}` : ', all passed'}). Nothing was sent.{' '}
          <Link href={done.href}>Open in Inbox</Link>
        </div>
      ) : (
        <Button variant="primary" onClick={() => void create()} disabled={busy || !campaignId}>{busy ? 'Adding…' : 'Send to Inbox for approval'}</Button>
      )}
      {error && <div role="alert" className="tag tag--danger ask__error">{error}</div>}
      <div className="muted-sm">A named approver must approve it in the Inbox; guards run again before anything is sent.</div>
    </section>
  );
}

/** One automatic summary of new emails and platform updates, prepared by Shell when the panel opens (D47). */
export type SummaryRequest = { summarise: NonNullable<AskInput['summarise']>; shown: string };

const HISTORY_TURNS = 6;

/**
 * Ask (DECISIONS D45, D47): one panel for questions about the whole platform and, for allowed operators, email.
 * Answers come from read-only tools; Ask never sends or changes anything. Shell checks for updates every 30 s and
 * hands this panel the lists and, on open, one summary request for items not summarised yet.
 */
export function AskPanel({ content, onClose, mail, turns, setTurns, updates, updateError, checkedAt, summary, onSummaryTaken }: {
  content: AskContent;
  onClose: () => void;
  /** Email is on for this account (operate role + emailChatAllowed). The server checks again on every call. */
  mail: boolean;
  turns: AskTurn[];
  setTurns: Dispatch<SetStateAction<AskTurn[]>>;
  updates: AskUpdates['sources'] | null;
  updateError: string | null;
  checkedAt: string | null;
  summary: SummaryRequest | null;
  onSummaryTaken: () => void;
}) {
  const path = usePathname();
  const [q, setQ] = useState('');
  const mailUpdates = updates?.find((u) => u.name === 'gmail');
  const platform = updates?.find((u) => u.name === 'platform');
  /** One model call at a time; derived from the turns so it survives closing and reopening the panel. */
  const pending = turns.some((t) => !t.answer && !t.error);
  const busy = useRef(false);

  const send = async (question: string, opts: { summarise?: SummaryRequest['summarise']; shown?: string } = {}) => {
    if (busy.current || pending) return;
    busy.current = true;
    const id = Date.now() + Math.random();
    const history = turns.filter((t) => t.answer).slice(-HISTORY_TURNS).map((t) => ({ question: t.question.slice(0, 500), answer: t.answer!.slice(0, 2000) }));
    setTurns((t) => [...t, { id, question, shown: opts.shown ?? question }]);
    const finish = (patch: Partial<AskTurn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    try {
      const r = await ask({ question, path, history, summarise: opts.summarise });
      finish(r.ok ? r.result : { error: r.error });
    } catch {
      finish({ error: 'The question could not be sent. Try again.' });
    } finally {
      busy.current = false;
    }
  };

  // The summary Shell prepared on open: one model call for new emails and platform updates, after any pending question.
  useEffect(() => {
    if (!summary || pending || busy.current) return;
    onSummaryTaken();
    void send(SUMMARY_QUESTION, { summarise: summary.summarise, shown: summary.shown });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, pending]);

  return (
    <aside aria-label="Ask" className="ask">
      <div className="ask__head">
        <div>
          <div style={{ font: '600 16px var(--font-display)', color: 'var(--color-heading)' }}>Ask</div>
          <div className="muted-sm">Looking at: {content.context}</div>
        </div>
        <button type="button" className="ask__close" aria-label="Close Ask" onClick={onClose}>×</button>
      </div>
      <div className="ask__body">
        <div className="muted-sm">{checkedAt ? `Updates last checked ${checkedAt}; checked every 30 seconds while this tab is open.` : 'Checking for updates…'}</div>
        {updateError && <div role="alert" className="tag tag--danger ask__error">{updateError}</div>}
        {mail && (
          <section className="ask__mail" aria-label="Email">
            {mailUpdates?.notice && <div className="muted-sm">{mailUpdates.notice}</div>}
            {mailUpdates?.error && <div role="alert" className="tag tag--danger ask__error">{mailUpdates.error}</div>}
            {mailUpdates && !mailUpdates.error && !mailUpdates.items.length && <div className="muted-sm">No emails yet.</div>}
            {!!mailUpdates?.items.length && (
              <details open>
                <summary className="ask__label">Latest emails ({mailUpdates.items.length})</summary>
                <ul className="ask__maillist">
                  {mailUpdates.items.map((m) => (
                    <li key={m.id}>
                      <strong>{m.title}</strong>
                      <span className="muted-sm">{m.subtitle} · {new Date(m.at).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
        {platform?.error && <div role="alert" className="tag tag--danger ask__error">{platform.error}</div>}
        {!!platform?.items.length && (
          <section className="ask__mail" aria-label="Platform updates">
            <details open>
              <summary className="ask__label">New platform updates ({platform.items.length})</summary>
              <ul className="ask__maillist">
                {platform.items.map((u) => (
                  <li key={u.id}>
                    {u.href ? <Link href={u.href}><strong>{u.title}</strong></Link> : <strong>{u.title}</strong>}
                    <span className="muted-sm">{u.subtitle} · {new Date(u.at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </details>
          </section>
        )}
        {!turns.length && content.question && <button type="button" className="ask__action" onClick={() => void send(content.question)}>{content.question}</button>}
        <div className="ask__turns" aria-live="polite">
          {turns.map((t) => (
            <div key={t.id} className="ask__turn">
              <div className="ask__q">{t.shown}</div>
              {/* Plain text only: never rendered as HTML or markdown, so text from an email cannot load anything. */}
              {t.answer && <div className="ask__a">{t.answer}</div>}
              {[{ label: 'Used', list: t.used }, { label: 'Looked at', list: t.read }].map(({ label, list }) => !!list?.length && (
                <div key={label} className="stack" style={{ gap: 6 }}>
                  <div className="ask__label">{label}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {list.map((u, i) =>
                      u.kind === 'record' && u.href ? (
                        <Link key={`${u.href}-${i}`} href={u.href} className="ask__chip">{u.label}</Link>
                      ) : (
                        <span key={`${u.label}-${i}`} className="ask__chip" title={u.kind === 'email' ? 'Email' : undefined}>{u.kind === 'email' ? '✉ ' : ''}{u.label}</span>
                      ),
                    )}
                  </div>
                </div>
              ))}
              {t.drafts?.map((d, i) => (
                <DraftCard key={i} d={d} done={t.draftResults?.[i]} onDone={(r) => setTurns((all) => all.map((x) => (x.id === t.id ? { ...x, draftResults: { ...x.draftResults, [i]: r } } : x)))} />
              ))}
              {t.notes?.map((n) => <div key={n} className="muted-sm">{n}</div>)}
              {t.error && <div role="alert" className="tag tag--danger ask__error">{t.error}</div>}
              {!t.answer && !t.error && <div className="muted">Reading the records…</div>}
            </div>
          ))}
        </div>
        <div className="muted-sm">Drafts go to the Inbox for approval. Ask never sends or changes anything itself.</div>
      </div>
      <form className="ask__form" onSubmit={(e) => { e.preventDefault(); const v = q.trim(); if (v && !pending && !busy.current) { void send(v); setQ(''); } }}>
        <label htmlFor="askbox" className="visually-hidden">Ask a question</label>
        <input id="askbox" type="text" maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} placeholder={mail ? 'Ask about records, email or the platform' : 'Ask about any account, campaign or number'} />
        <Button variant="primary" size="lg" type="submit" disabled={pending}>Send</Button>
      </form>
    </aside>
  );
}
