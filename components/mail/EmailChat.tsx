'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { askEmails, loadChatMails } from '@/lib/actions/email-chat';
import { SUMMARY_QUESTION, type InboxMail } from '@/lib/mail/inbox-query';
import '@/components/shell/AskPanel.css';
import './EmailChat.css';

const REFRESH_MS = 30_000;
type Turn = { id: number; question: string; answer?: string; used?: { id: string; subject: string }[]; error?: string };

/** Side panel: lists labelled test mail, summarises new arrivals and answers questions. Polls only while open. */
export function EmailChat({ onClose }: { onClose: () => void }) {
  const [mails, setMails] = useState<InboxMail[] | null>(null);
  const [mailError, setMailError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [pending, setPending] = useState(false);
  const loading = useRef(false);
  /** One model call at a time; ids already sent for a summary are not summarised again while the panel is open. */
  const busy = useRef(false);
  const summarised = useRef(new Set<string>());
  const nextTurn = useRef(0);

  useEffect(() => {
    let stopped = false;
    const refresh = async () => {
      if (loading.current || document.visibilityState !== 'visible') return;
      loading.current = true;
      try {
        const r = await loadChatMails();
        if (stopped) return;
        if (r.ok) {
          setMails(r.result);
          setCheckedAt(new Date().toLocaleTimeString());
          setMailError(null);
        } else setMailError(r.error);
      } catch {
        if (!stopped) setMailError('Could not check for new email. Retrying.');
      } finally {
        loading.current = false;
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
  }, []);

  const send = async (question: string, onlyIds?: string[]) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    const id = nextTurn.current++;
    setTurns((t) => [...t, { id, question: onlyIds ? `Summary of ${onlyIds.length} new email${onlyIds.length === 1 ? '' : 's'}` : question }]);
    const finish = (patch: Partial<Turn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    try {
      const r = await askEmails(question, onlyIds);
      finish(r.ok ? r.result : { error: r.error });
    } catch {
      finish({ error: 'The question could not be sent. Try again.' });
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  // Summarise mail the panel has not summarised yet. Runs again after a question finishes, so nothing is skipped.
  useEffect(() => {
    if (pending || busy.current || !mails) return;
    const fresh = mails.filter((m) => !summarised.current.has(m.id)).map((m) => m.id);
    if (!fresh.length) return;
    fresh.forEach((id) => summarised.current.add(id));
    void send(SUMMARY_QUESTION, fresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mails, pending]);

  return (
    <aside aria-label="Email chat" className="ask">
      <div className="ask__head">
        <div>
          <div style={{ font: '600 16px var(--font-display)', color: 'var(--color-heading)' }}>Email chat · Gemini</div>
          <div className="muted-sm">{checkedAt ? `Last checked ${checkedAt}. Checks every 30 seconds.` : 'Checking Gmail…'}</div>
        </div>
        <button type="button" className="ask__close" aria-label="Close Email chat" onClick={onClose}>×</button>
      </div>
      <div className="ask__body">
        <div className="muted-sm">
          Reads only emails with your test label (default <strong>gtm-test</strong>). Label synthetic data only: the Gemini free tier may use
          it to improve Google products. It never sends or changes email.
        </div>
        {mailError && <div role="alert" className="tag tag--danger mailchat__error">{mailError}</div>}
        {mails?.length === 0 && <div className="muted">No labelled emails yet.</div>}
        {!!mails?.length && (
          <details>
            <summary className="ask__label">Latest emails ({mails.length})</summary>
            <ul className="mailchat__list">
              {mails.map((m) => (
                <li key={m.id}>
                  <details>
                    <summary>
                      <strong>{m.subject || '(no subject)'}</strong>
                      <span className="muted-sm">{m.from} · {new Date(m.receivedAt).toLocaleString()}</span>
                    </summary>
                    <p className="mailchat__text">{m.text}</p>
                  </details>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="mailchat__turns" aria-live="polite">
          {turns.map((t) => (
            <div key={t.id} className="mailchat__turn">
              <div className="ask__q">{t.question}</div>
              {t.answer && <div className="ask__a">{t.answer}</div>}
              {t.used && t.used.length > 0 && <div className="muted-sm">Used: {t.used.map((u) => u.subject).join('; ')}</div>}
              {t.error && <div role="alert" className="tag tag--danger mailchat__error">{t.error}</div>}
              {!t.answer && !t.error && <div className="muted">Reading the emails…</div>}
            </div>
          ))}
        </div>
      </div>
      <form className="ask__form" onSubmit={(e) => { e.preventDefault(); if (q.trim() && !busy.current) { void send(q.trim()); setQ(''); } }}>
        <label htmlFor="mailbox-question" className="visually-hidden">Ask about the emails or the platform</label>
        <input id="mailbox-question" type="text" maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about emails or the platform" />
        <Button variant="primary" size="lg" type="submit" disabled={pending}>Send</Button>
      </form>
    </aside>
  );
}
