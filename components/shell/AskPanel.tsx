'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button } from '@/components/Button';
import { ask, type AskUpdates } from '@/lib/actions/ask';
import { SUMMARY_QUESTION, type AskInput, type Source } from '@/lib/ask/core';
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
export type AskTurn = { id: number; question: string; shown: string; answer?: string; used?: Source[]; read?: Source[]; notes?: string[]; error?: string };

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
