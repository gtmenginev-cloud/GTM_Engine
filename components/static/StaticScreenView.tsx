'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Plays back a crawled mockup: `states` are the screen's HTML states and `next[state][button]` is the state that
 * button leads to (-1: the button changes nothing in the design). Tabs and cards switch state; in-app links
 * navigate client-side. MOCK: actions the design does not implement (New brief, Log a referral, Nudge, ...) are
 * roadmap features outside the hackathon scope; they show a notice instead of failing silently.
 */
export function StaticScreenView({ css, states, next }: { css: string; states: string[]; next: number[][] }) {
  const [state, setState] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const roadmap = (el: Element) => {
    const label = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    setNotice(`${label ? `“${label}” is` : 'This action is'} on the roadmap and not built yet. This screen is a design preview with sample data.`);
  };

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const target = e.target as Element;
    const link = target.closest('a');
    if (link && root.current?.contains(link)) {
      const href = link.getAttribute('href') ?? '';
      if (href.startsWith('/') && !href.startsWith('//')) { e.preventDefault(); router.push(href); return; }
      if (href === '' || href === '#') { e.preventDefault(); roadmap(link); }
      return;
    }
    const button = target.closest('button');
    if (!button || !root.current?.contains(button)) return;
    e.preventDefault();
    const index = [...root.current.querySelectorAll('main button')].indexOf(button);
    const to = next[state]?.[index] ?? -1;
    if (to >= 0) {
      setState(to);
      // Some designed tabs reuse another tab's content (Library shows the Board); say so rather than look broken.
      const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      const label = (button.textContent ?? '').replace(/\s+/g, ' ').trim();
      setNotice(text(states[to]) === text(states[state]) ? `A dedicated “${label}” view is on the roadmap; the design shows the same list for now.` : null);
      return;
    }
    if (button.getAttribute('role') === 'tab' && button.hasAttribute('aria-selected')) return; // already the open tab
    roadmap(button);
  }

  return (
    <div className="dc" style={{ flex: '1 1 480px', minWidth: 0, display: 'flex' }}>
      <style>{css}</style>
      <div ref={root} className="dc__screen" onClick={onClick} style={{ flex: 1, minWidth: 0 }} dangerouslySetInnerHTML={{ __html: states[state] ?? '' }} />
      {notice && (
        <div role="status" className="toast" onClick={() => setNotice(null)}>
          {notice} <button type="button" className="toast__close" aria-label="Dismiss">×</button>
        </div>
      )}
    </div>
  );
}
