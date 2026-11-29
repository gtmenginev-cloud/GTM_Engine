'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { ask, type AskAnswer } from '@/lib/actions/ask';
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

/** Ask: reads the CRM, Brain, campaigns and the current screen; links the records used; never sends anything. */
export function AskPanel({ content, onClose }: { content: AskContent; onClose: () => void }) {
  const path = usePathname();
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  const [res, setRes] = useState<AskAnswer | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (question: string) => start(async () => { setAsked(question); setErr(null); const r = await ask(question, path); if (r.ok) setRes(r.result); else setErr(r.error); });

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
        {!asked && content.question && <button type="button" className="ask__action" onClick={() => send(content.question)}>{content.question}</button>}
        {asked && <div className="ask__q">{asked}</div>}
        {pending && <div className="muted">Reading the records…</div>}
        {err && <div role="alert" className="tag tag--danger" style={{ whiteSpace: 'normal' }}>{err}</div>}
        {res && !pending && (
          <>
            <div className="ask__a">{res.answer}</div>
            {res.used.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                <div className="ask__label">Used</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{res.used.map((u) => <Link key={u.href + u.label} href={u.href} className="ask__chip">{u.label}</Link>)}</div>
              </div>
            )}
          </>
        )}
        <div className="muted-sm">Drafts go to the Inbox for approval. Ask never sends anything itself.</div>
      </div>
      <form className="ask__form" onSubmit={(e) => { e.preventDefault(); if (q.trim()) { send(q); setQ(''); } }}>
        <label htmlFor="askbox" className="visually-hidden">Ask a question</label>
        <input id="askbox" type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask about any account, campaign or number" />
        <Button variant="primary" size="lg" type="submit" disabled={pending}>Send</Button>
      </form>
    </aside>
  );
}
