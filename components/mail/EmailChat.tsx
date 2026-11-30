'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { askEmails, loadChatMails } from '@/lib/actions/email-chat';
import type { InboxMail } from '@/lib/mail/inbox-query';
import './EmailChat.css';

const REFRESH_MS = 30_000;
type Turn = { question: string; answer?: string; used?: { id: string; subject: string }[]; error?: string };

export function EmailChat({ label }: { label: string }) {
  const [mails, setMails] = useState<InboxMail[] | null>(null);
  const [mailError, setMailError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState('');
  const [pending, setPending] = useState(false);
  const loading = useRef(false);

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

  const send = async (question: string) => {
    setPending(true);
    setTurns((t) => [...t, { question }]);
    const finish = (patch: Partial<Turn>) => setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, ...patch } : x)));
    try {
      const r = await askEmails(question);
      finish(r.ok ? r.result : { error: r.error });
    } catch {
      finish({ error: 'The question could not be sent. Try again.' });
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <header>
        <h1 style={{ margin: 0 }}>Email chat</h1>
        <p className="muted-sm">
          Reads only test emails with the Gmail label <strong>{label}</strong>. Label synthetic data only: the Gemini free tier may use it to
          improve Google products. It never sends or changes email.
        </p>
      </header>
      <div className="mailchat">
        <section aria-label="Test emails" className="mailchat__panel">
          <div className="muted-sm">{checkedAt ? `Last checked ${checkedAt}. Checks every 30 seconds.` : 'Checking Gmail…'}</div>
          {mailError && <div role="alert" className="tag tag--danger mailchat__error">{mailError}</div>}
          {mails?.length === 0 && <div className="muted">No emails with this label yet.</div>}
          <ul className="mailchat__list">
            {mails?.map((m) => (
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
        </section>
        <section aria-label="Chat about the emails" className="mailchat__panel">
          <div className="mailchat__turns" aria-live="polite">
            {turns.length === 0 && <div className="muted">Try: “Summarise the newest emails” or “Who is asking for a meeting?”</div>}
            {turns.map((t, i) => (
              <div key={i} className="mailchat__turn">
                <div className="mailchat__q">{t.question}</div>
                {t.answer && <div className="mailchat__a">{t.answer}</div>}
                {t.used && t.used.length > 0 && <div className="muted-sm">Used: {t.used.map((u) => u.subject).join('; ')}</div>}
                {t.error && <div role="alert" className="tag tag--danger mailchat__error">{t.error}</div>}
                {!t.answer && !t.error && <div className="muted">Reading the emails…</div>}
              </div>
            ))}
          </div>
          <form className="mailchat__form" onSubmit={(e) => { e.preventDefault(); if (q.trim() && !pending) { void send(q.trim()); setQ(''); } }}>
            <label htmlFor="mailbox-question" className="visually-hidden">Ask about the emails</label>
            <input id="mailbox-question" type="text" maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about the emails" />
            <Button variant="primary" type="submit" disabled={pending}>Send</Button>
          </form>
        </section>
      </div>
    </>
  );
}
