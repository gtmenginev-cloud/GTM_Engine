'use client';

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Button } from '@/components/Button';
import { Tag } from '@/components/Tag';
import type { DraftCheck } from '@/lib/outbound/workspace/checks';
import { BLOCK_LABEL, type Block } from '@/lib/outbound/workspace/types';

/** Cited page. Opens in a new tab; says so when there is nothing to cite. */
export function SourceLink({ url, label }: { url: string | null; label?: string }) {
  if (!url || !/^https?:\/\//.test(url)) return <span className="muted-sm">No source link</span>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="ob-source">
      {label ?? new URL(url).hostname.replace(/^www\./, '')}<span aria-hidden="true"> ↗</span><span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  );
}

export function BlockBadge({ block, full }: { block: Block; full?: boolean }) {
  return full ? (
    <div className="ob-notice ob-notice--danger" role="note"><strong>Blocked: {BLOCK_LABEL[block.kind]}.</strong> {block.reason}. No reveal, research or sequence.</div>
  ) : (
    <span title={block.reason}><Tag tone="danger">{BLOCK_LABEL[block.kind]}</Tag><span className="visually-hidden">: {block.reason}</span></span>
  );
}

const MARK = { pass: ['✓', 'Pass'], fail: ['✕', 'Fail'], warn: ['!', 'Check'] } as const;
/** One line per rule with the word pass or fail, failures first. */
export function GateResultList({ checks }: { checks: DraftCheck[] }) {
  const order = { fail: 0, warn: 1, pass: 2 };
  return (
    <ul className="ob-gates" aria-label="Rules checks">
      {[...checks].sort((a, b) => order[a.result] - order[b.result]).map((c) => (
        <li key={c.key} className={`ob-gates__item ob-gates__item--${c.result}`}>
          <span className="ob-gates__mark"><span aria-hidden="true">{MARK[c.result][0]}</span> {MARK[c.result][1]}</span>
          <span><span className="strong">{c.label}</span>{(c.result !== 'pass') && <span className="ob-gates__detail"> {c.detail}</span>}</span>
        </li>
      ))}
    </ul>
  );
}

export function ErrorState({ title = 'This screen could not load', message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <div className="card ob-state" role="alert">
      <h2 className="section-title">{title}</h2>
      <p className="muted">{message}</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Skeleton({ rows = 6, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="card ob-skel">
      <span className="visually-hidden">{label}</span>
      {Array.from({ length: rows }, (_, i) => <span key={i} aria-hidden="true" className="ob-skel__line" style={{ width: `${92 - ((i * 17) % 40)}%` }} />)}
    </div>
  );
}

/** Button with a small panel. Escape or leaving it closes it, and Escape returns focus to the button. */
export function Menu({ label, children, variant = 'secondary', align = 'left' }: { label: ReactNode; children: (close: () => void) => ReactNode; variant?: 'secondary' | 'soft'; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !open) return;
    e.nativeEvent.stopImmediatePropagation(); // a drawer behind it stays open
    setOpen(false);
    ref.current?.querySelector('button')?.focus();
  };
  return (
    <div ref={ref} className="ob-menu" onKeyDown={onKey} onBlur={(e) => { if (e.relatedTarget && !ref.current?.contains(e.relatedTarget)) setOpen(false); }}>
      <Button size="sm" variant={variant} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{label} <span aria-hidden="true" className="ob-caret">▾</span></Button>
      {open && (
        <>
          <div className="ob-menu__shade" aria-hidden="true" onClick={() => setOpen(false)} />
          <div id={id} className={`ob-menu__panel ob-menu__panel--${align}`}>{children(() => setOpen(false))}</div>
        </>
      )}
    </div>
  );
}

/** In-page tabs with arrow keys. (components/Tabs.tsx is for tabs that are links.) */
export function LocalTabs<K extends string>({ tabs, active, onChange, label, children }: { tabs: { key: K; label: string }[]; active: K; onChange: (k: K) => void; label: string; children: ReactNode }) {
  const id = useId();
  const move = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.key === active);
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
    if (n === null) return;
    e.preventDefault();
    const next = tabs[(n + tabs.length) % tabs.length];
    onChange(next.key);
    document.getElementById(`${id}-${next.key}`)?.focus();
  };
  return (
    <>
      <div role="tablist" aria-label={label} className="tabs" onKeyDown={move}>
        {tabs.map((t) => <button key={t.key} id={`${id}-${t.key}`} type="button" role="tab" aria-selected={t.key === active} aria-controls={`${id}-panel`} tabIndex={t.key === active ? 0 : -1} className="ob-tab" onClick={() => onChange(t.key)}>{t.label}</button>)}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${active}`} className="stack" style={{ gap: 14 }}>{children}</div>
    </>
  );
}
