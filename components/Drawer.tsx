'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Right-side dialog. Focus moves in on open, stays inside with Tab, and returns to the opener on close. Escape closes. */
export function Drawer({ title, onClose, children, size = 'md' }: { title: ReactNode; onClose: () => void; children: ReactNode; size?: 'md' | 'lg' }) {
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close.current();
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const [first, last] = [items[0], items[items.length - 1]];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, []);

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} className={`drawer${size === 'lg' ? ' drawer--lg' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
          <h2 id={id} className="section-title" style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="ask__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </aside>
    </div>
  );
}
