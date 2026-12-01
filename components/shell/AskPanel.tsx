'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Button } from '@/components/Button';
import { ask, checkAskUpdates } from '@/lib/actions/ask';
import type { Source } from '@/lib/ask/core';
import { claimUnsummarised } from '@/lib/ask/seen';
import type { UpdateItem } from '@/lib/ask/sources/types';
import { SUMMARY_QUESTION } from '@/lib/mail/inbox-query';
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

const REFRESH_MS = 30_000;
const HISTORY_TURNS = 6;

/**
 * Ask (DECISIONS D45): one panel for questions about the whole platform and, for allowed operators, the test mailbox.
 * Answers come from read-only tools; Ask never sends or changes anything. With `mail`, it lists labelled test email,
 * checks every 30 s while open, and summarises each new email once per browser.
 */
export function AskPanel({ content, onClose, mail, turns, setTurns }: {
  content: AskContent;
  onClose: () => void;
  /** Email is on for this account (operate role + emailChatAllowed). The server checks again on every call. */
  mail: boolean;
  turns: AskTurn[];
  setTurns: Dispatch<SetStateAction<AskTurn[]>>;
}) {
  const path = usePathname();
  const [q, setQ] = useState('');
  const [mails, setMails] = useState<UpdateItem[] | null>(null);
  const [mailError, setMailError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  /** One model call at a time; derived from the turns so it survives closing and reopening the panel. */
  const pending = turns.some((t) => !t.answer && !t.error);
  const busy = useRef(false);

  const send = async (question: string, opts: { onlyMailIds?: string[]; shown?: string } = {}) => {
    if (busy.current || pending) return;
    busy.current = true;
    const id = Date.now() + Math.random();
    const history = turns.filter((t) => t.answer).slice(-HISTORY_TURNS).map((t) => ({ question: t.question.slice(0, 500), answer: t.answer!.slice(0, 2000) }));
    setTurns((t) => [...t, { id, question, shown: opts.shown ?? question }]);
    const finish = (patch: Partial<AskTurn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    try {
      const r = await ask({ question, path, history, onlyMailIds: opts.onlyMailIds });
      finish(r.ok ? r.result : { error: r.error });
    } catch {
      finish({ error: 'The question could not be sent. Try again.' });
    } finally {
      busy.current = false;
    }
  };

  // Email list: checks while the panel is open and the tab visible. Both flags belong to this effect run: React
  // Strict Mode mounts twice in development, and a shared flag dropped the first load (fixed in 157b205).
  useEffect(() => {
    if (!mail) return;
    let stopped = false;
    let loading = false;
    const refresh = async () => {
      if (loading || document.visibilityState !== 'visible') return;
      loading = true;
      try {
        const r = await checkAskUpdates();
        if (stopped) return;
        if (!r.ok) return setMailError(r.error);
        const src = r.result.sources[0];
        if (!src) return;
        if (src.error) setMailError(src.error);
        else {
          setMails(src.items);
          setMailError(null);
          setCheckedAt(new Date().toLocaleTimeString());
        }
      } catch {
        if (!stopped) setMailError('Could not check for new email. Retrying.');
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [mail]);

  // Summarise email no tab has summarised yet. Runs again after a question finishes, so nothing is skipped.
  useEffect(() => {
    if (pending || busy.current || !mails?.length) return;
    const fresh = claimUnsummarised(window.localStorage, mails.map((m) => m.id));
    if (!fresh.length) return;
    void send(SUMMARY_QUESTION, { onlyMailIds: fresh, shown: `Summary of ${fresh.length} new email${fresh.length === 1 ? '' : 's'}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mails, pending]);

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
        {mail && (
          <section className="ask__mail" aria-label="Email">
            <div className="muted-sm">
              {checkedAt ? `Email last checked ${checkedAt}; checks every 30 seconds.` : 'Checking email…'} Reads only emails with the test label
              (default <strong>gtm-test</strong>). Label synthetic data only: the Gemini free tier may use it to improve Google products.
            </div>
            {mailError && <div role="alert" className="tag tag--danger ask__error">{mailError}</div>}
            {mails?.length === 0 && <div className="muted-sm">No labelled emails yet.</div>}
            {!!mails?.length && (
              <details open>
                <summary className="ask__label">Latest emails ({mails.length})</summary>
                <ul className="ask__maillist">
                  {mails.map((m) => (
                    <li key={m.id}>
                      <details>
                        <summary>
                          <strong>{m.title}</strong>
                          <span className="muted-sm">{m.subtitle} · {new Date(m.at).toLocaleString()}</span>
                        </summary>
                        {m.text && <p className="ask__mailtext">{m.text}</p>}
                      </details>
                    </li>
                  ))}
                </ul>
              </details>
            )}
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
