'use client';

import { useLayoutEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { KillSwitch } from '@/components/shell/KillSwitch';
import { Button } from '@/components/Button';
import { Tag } from '@/components/Tag';
import { OutboundNav } from '../OutboundNav';
import { THEME_COOKIE, type Theme } from './theme';
import { dismissToast, dispatch, toast, useToasts, useWs } from './store';

const cookieTheme = (): Theme => (document.cookie.split('; ').includes(`${THEME_COOKIE}=dark`) ? 'dark' : 'light');

/** Frame of every /outbound page: theme, header with the global kill switch, sub-nav, content, toasts. */
export function OutboundFrame({ theme: initial, mode, killSwitch, canTurnOff, sentToday, children }: { theme: Theme; mode: 'mock' | 'live' | 'error'; killSwitch: boolean; canTurnOff: boolean; sentToday: number; children: ReactNode }) {
  const [theme, setTheme] = useState(initial);
  // The router may replay a cached layout from before the last toggle; the cookie is the truth.
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads an external value once on mount
    setTheme(cookieTheme());
  }, []);
  const pick = (t: Theme) => {
    document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=31536000; samesite=lax`;
    setTheme(t);
  };
  return (
    <div className="ob" data-theme={theme}>
      <header className="ob-header">
        <div className="ob-header__row">
          <span className="ob-header__title">Outbound</span>
          {/* Drafts, replies and research are mock in every Apollo mode. */}
          <Tag tone="warning">Mock data</Tag>
          {mode !== 'mock' && <Tag tone="danger">{mode === 'live' ? 'Apollo live mode: not connected' : 'APOLLO_MODE is wrong'}</Tag>}
          <div className="ob-header__actions">
            <MockTools />
            <button type="button" className="ob-link" aria-pressed={theme === 'dark'} onClick={() => pick(theme === 'dark' ? 'light' : 'dark')}>Dark theme {theme === 'dark' ? 'on' : 'off'}</button>
            <KillSwitch on={killSwitch} canTurnOff={canTurnOff} sentToday={sentToday} variant="switch" />
          </div>
        </div>
        <OutboundNav />
      </header>
      <main className="ob-main">{children}</main>
      <Toaster />
    </div>
  );
}

function MockTools() {
  const { credits } = useWs();
  const [asking, setAsking] = useState(false);
  if (asking) {
    return (
      <span role="group" aria-label="Reset mock data" className="row">
        <span className="muted">Clear all changes made here?</span>
        <Button size="sm" variant="danger-outline" autoFocus onClick={() => { dispatch({ type: 'reset' }); setAsking(false); toast('Mock data reset'); }}>Reset</Button>
        <Button size="sm" onClick={() => setAsking(false)}>Keep</Button>
      </span>
    );
  }
  return (
    <>
      <span className="muted" title="What Apollo would charge for your reveals. Nothing was spent.">Reveal credits: {credits} (mock)</span>
      <button type="button" className="ob-link" onClick={() => setAsking(true)}>Reset mock data</button>
    </>
  );
}

function Toaster() {
  const list = useToasts();
  return (
    <div className="ob-toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`ob-toast${t.tone === 'error' ? ' ob-toast--error' : ''}`}>
          <span>{t.text}</span>
          {t.undo && <button type="button" onClick={() => { t.undo!(); dismissToast(t.id); }}>Undo</button>}
          <button type="button" aria-label="Dismiss message" onClick={() => dismissToast(t.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
