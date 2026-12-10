'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';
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
export type AskTurn = {
  id: number;
  question: string;
  shown: string;
  answer?: string;
  used?: Source[];
  read?: Source[];
  notes?: string[];
  error?: string;
  drafts?: DraftProposal[];
  draftResults?: Record<number, DraftResult>;
  /** How long the answer took, measured in the browser. */
  ms?: number;
};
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
const MAX_QUESTION = 500;

/** Starter questions for an empty chat. They use the same read-only tools as any other question. */
const STARTERS = [
  'What is new today? Summarise everything that needs attention.',
  'Summarise my campaigns and how research is going.',
  'Which accounts passed research, and what did we find?',
  'Any replies or approvals waiting for me?',
];

function Icon({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  expand: 'M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7',
  collapse: 'M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7',
  close: 'M18 6 6 18M6 6l12 12',
  plus: 'M12 5v14M5 12h14',
  send: 'M5 12h14M13 6l6 6-6 6',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  check: 'M5 12l5 5L20 7',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
};

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="ask__iconbtn ask__iconbtn--sm"
      aria-label={done ? 'Copied' : 'Copy answer'}
      title={done ? 'Copied' : 'Copy answer'}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      <Icon d={done ? ICONS.check : ICONS.copy} size={14} />
    </button>
  );
}

function SourceChips({ label, list }: { label: string; list?: Source[] }) {
  if (!list?.length) return null;
  return (
    <div className="ask__sources">
      <div className="ask__label">{label}</div>
      <div className="ask__chips">
        {list.map((u, i) =>
          u.kind === 'record' && u.href ? (
            <Link key={`${u.href}-${i}`} href={u.href} className="ask__chip">{u.label}</Link>
          ) : (
            <span key={`${u.label}-${i}`} className="ask__chip" title={u.kind === 'email' ? 'Email' : undefined}>{u.kind === 'email' ? '✉ ' : ''}{u.label}</span>
          ),
        )}
      </div>
    </div>
  );
}

/**
 * Ask (DECISIONS D45, D47, D74): one chat for questions about the whole platform and, for allowed operators, email.
 * Answers come from read-only tools; Ask never sends or changes anything. Shell checks for updates every 30 s and
 * hands this panel the lists and, on open, one summary request for items not summarised yet. The panel docks on the
 * right or expands to a large chat window over the page (Escape or the collapse button docks it again).
 */
export function AskPanel({ content, onClose, mail, turns, setTurns, updates, updateError, checkedAt, summary, onSummaryTaken, expanded, onToggleExpand }: {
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
  expanded: boolean;
  onToggleExpand: () => void;
}) {
  const path = usePathname();
  const [q, setQ] = useState('');
  const mailUpdates = updates?.find((u) => u.name === 'gmail');
  const platform = updates?.find((u) => u.name === 'platform');
  /** One model call at a time; derived from the turns so it survives closing and reopening the panel. */
  const pending = turns.some((t) => !t.answer && !t.error);
  const busy = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const send = async (question: string, opts: { summarise?: SummaryRequest['summarise']; shown?: string } = {}) => {
    if (busy.current || pending) return;
    busy.current = true;
    const id = Date.now() + Math.random();
    const t0 = performance.now();
    const history = turns.filter((t) => t.answer).slice(-HISTORY_TURNS).map((t) => ({ question: t.question.slice(0, 500), answer: t.answer!.slice(0, 2000) }));
    setTurns((t) => [...t, { id, question, shown: opts.shown ?? question }]);
    const finish = (patch: Partial<AskTurn>) => setTurns((t) => t.map((x) => (x.id === id ? { ...x, ...patch, ms: performance.now() - t0 } : x)));
    try {
      const r = await ask({ question, path, history, summarise: opts.summarise });
      finish(r.ok ? r.result : { error: r.error });
    } catch {
      finish({ error: 'The question could not be sent. Try again.' });
    } finally {
      busy.current = false;
    }
  };

  const submit = () => {
    const v = q.trim();
    if (!v || pending || busy.current) return;
    void send(v);
    setQ('');
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  // The summary Shell prepared on open: one model call for new emails and platform updates, after any pending question.
  useEffect(() => {
    if (!summary || pending || busy.current) return;
    onSummaryTaken();
    void send(SUMMARY_QUESTION, { summarise: summary.summarise, shown: summary.shown });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary, pending]);

  // Keep the newest message in view.
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [turns, expanded]);

  // The question box grows with its text, up to a few lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, expanded ? 200 : 140)}px`;
  }, [q, expanded]);

  // Docked: fill the window below the top bar, so the question box is always in view (the panel sticks to the top when
  // the page scrolls). Written to a CSS variable; the narrow layout ignores it.
  const aside = useRef<HTMLElement>(null);
  useEffect(() => {
    if (expanded) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = aside.current;
        if (el) el.style.setProperty('--ask-h', `${Math.round(window.innerHeight - Math.max(0, el.getBoundingClientRect().top))}px`);
      });
    };
    fit();
    window.addEventListener('scroll', fit, { passive: true });
    window.addEventListener('resize', fit);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', fit);
      window.removeEventListener('resize', fit);
    };
  }, [expanded]);

  // Expanded: Escape docks the panel again, the page behind does not scroll, and the cursor goes to the question box.
  useEffect(() => {
    if (!expanded) return;
    const onEsc = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') onToggleExpand(); };
    document.addEventListener('keydown', onEsc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    box.current?.focus();
    return () => {
      document.removeEventListener('keydown', onEsc);
      document.body.style.overflow = overflow;
    };
  }, [expanded, onToggleExpand]);

  const starters = [content.question, ...STARTERS].filter((s, i, all) => s && all.indexOf(s) === i).slice(0, expanded ? 4 : 3);
  const updateCount = (mail ? mailUpdates?.items.length ?? 0 : 0) + (platform?.items.length ?? 0);

  const updatesBlock = (
    <>
      <div className="muted-sm">{checkedAt ? `Updates last checked ${checkedAt}; checked every 30 seconds while this tab is open.` : 'Checking for updates…'}</div>
      {updateError && <div role="alert" className="tag tag--danger ask__error">{updateError}</div>}
      {mail && (
        <section className="ask__mail" aria-label="Email">
          {mailUpdates?.notice && <div className="muted-sm">{mailUpdates.notice}</div>}
          {mailUpdates?.error && <div role="alert" className="tag tag--danger ask__error">{mailUpdates.error}</div>}
          {mailUpdates && !mailUpdates.error && !mailUpdates.items.length && <div className="muted-sm">No emails yet.</div>}
          {!!mailUpdates?.items.length && (
            <details open={expanded}>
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
          <details open={expanded}>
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
    </>
  );

  const panel = (
    <aside
      ref={aside}
      aria-label="Ask"
      className={`ask${expanded ? ' ask--expanded' : ''}`}
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded || undefined}
    >
      <header className="ask__head">
        <span className="ask__mark" aria-hidden="true"><Icon d={ICONS.spark} size={16} /></span>
        <div className="ask__title">
          <div className="ask__name">Ask</div>
          <div className="muted-sm ask__context">Looking at: {content.context} · read only</div>
        </div>
        <div className="ask__tools">
          <button type="button" className="ask__iconbtn" onClick={() => setTurns([])} disabled={pending || !turns.length} aria-label="New chat" title="New chat">
            <Icon d={ICONS.plus} />
          </button>
          <button type="button" className="ask__iconbtn" onClick={onToggleExpand} aria-label={expanded ? 'Dock Ask to the side' : 'Expand Ask'} title={expanded ? 'Dock to the side (Esc)' : 'Expand'}>
            <Icon d={expanded ? ICONS.collapse : ICONS.expand} />
          </button>
          <button type="button" className="ask__iconbtn" aria-label="Close Ask" title="Close" onClick={onClose}>
            <Icon d={ICONS.close} />
          </button>
        </div>
      </header>

      <div className="ask__main">
        <div className="ask__chat">
          <div className="ask__body" ref={scroller}>
            <div className="ask__inner">
              {(updateCount > 0 || updateError || mail) && <div className="ask__updates ask__updates--inline">{updatesBlock}</div>}

              {!turns.length && (
                <div className="ask__empty">
                  <span className="ask__mark ask__mark--lg" aria-hidden="true"><Icon d={ICONS.spark} size={22} /></span>
                  <div className="ask__emptytitle">How can I help?</div>
                  <p className="muted-sm">
                    I answer from the CRM, the Brain and campaign results{mail ? ', and your email' : ''}, and I link every record I used.
                    I never send or change anything.
                  </p>
                  <div className="ask__starters">
                    {starters.map((s) => (
                      <button key={s} type="button" className="ask__starter" onClick={() => void send(s)} disabled={pending}>{s}</button>
                    ))}
                  </div>
                </div>
              )}

              <div className="ask__turns" aria-live="polite">
                {turns.map((t) => (
                  <div key={t.id} className="ask__turn">
                    <div className="ask__q">{t.shown}</div>
                    <div className="ask__reply">
                      <span className="ask__mark" aria-hidden="true"><Icon d={ICONS.spark} size={14} /></span>
                      <div className="ask__replybody">
                        {/* Plain text only: never rendered as HTML or markdown, so text from an email cannot load anything. */}
                        {t.answer && <div className="ask__a">{t.answer}</div>}
                        {!t.answer && !t.error && (
                          <div className="ask__typing" role="status">
                            <span className="ask__dots" aria-hidden="true"><i /><i /><i /></span> Reading the records…
                          </div>
                        )}
                        {t.error && <div role="alert" className="tag tag--danger ask__error">{t.error}</div>}
                        <SourceChips label="Used" list={t.used} />
                        <SourceChips label="Looked at" list={t.read} />
                        {t.drafts?.map((d, i) => (
                          <DraftCard key={i} d={d} done={t.draftResults?.[i]} onDone={(r) => setTurns((all) => all.map((x) => (x.id === t.id ? { ...x, draftResults: { ...x.draftResults, [i]: r } } : x)))} />
                        ))}
                        {t.notes?.map((n) => <div key={n} className="muted-sm">{n}</div>)}
                        {(t.answer || t.error) && (
                          <div className="ask__meta">
                            {t.ms != null && <span>{(t.ms / 1000).toFixed(1)} s</span>}
                            {t.answer && <CopyButton text={t.answer} />}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <form className="ask__form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="ask__composer">
              <label htmlFor="askbox" className="visually-hidden">Ask a question</label>
              <textarea
                id="askbox"
                ref={box}
                rows={1}
                maxLength={MAX_QUESTION}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKey}
                placeholder={mail ? 'Ask about records, email or the platform…' : 'Ask about any account, campaign or number…'}
              />
              <button type="submit" className="ask__send" disabled={pending || !q.trim()} aria-label="Send">
                <Icon d={ICONS.send} />
              </button>
            </div>
            <div className="ask__hint">
              <span>Enter to send · Shift+Enter for a new line</span>
              {q.length > MAX_QUESTION - 100 ? <span>{q.length}/{MAX_QUESTION}</span> : expanded && <span>Drafts go to the Inbox for approval</span>}
            </div>
          </form>
        </div>

        {expanded && (
          <div className="ask__rail" aria-label="Updates">
            <div className="ask__label ask__railtitle">Updates</div>
            {updatesBlock}
            {!updateCount && !updateError && !mail && <div className="muted-sm">Nothing new right now.</div>}
          </div>
        )}
      </div>
    </aside>
  );

  if (!expanded) return panel;
  return (
    <div className="ask__overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onToggleExpand(); }}>
      {panel}
    </div>
  );
}
