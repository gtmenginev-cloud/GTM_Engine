'use client';

import { useEffect, type ReactNode } from 'react';
import type { AskContent } from './AskPanel';
import { useShell } from './Shell';

/** Lets page content (e.g. an "Ask why" link) open the Ask panel. */
export const useAsk = () => ({ toggleAsk: useShell().toggleAsk });

/**
 * Page wrapper inside the shell. Registers the page's Ask context and lays out the content column.
 * `layout="bare"` leaves layout to the page (e.g. Inbox with its own columns).
 */
export function PageFrame({
  ask,
  layout = 'page',
  children,
}: {
  ask?: AskContent;
  layout?: 'page' | 'bare';
  children: ReactNode;
  /** Legacy props from the clickable prototype; the shell now derives these from the session. */
  active?: string;
  home?: string;
  person?: string;
  role?: string;
  scope?: string;
}) {
  const { setAsk } = useShell();
  useEffect(() => {
    setAsk(ask ?? null);
    return () => setAsk(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.context, ask?.question]);

  if (layout === 'bare') return <>{children}</>;
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      {children}
    </main>
  );
}
