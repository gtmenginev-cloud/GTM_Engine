'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { KillSwitch } from '@/components/shell/KillSwitch';
import { Button } from '@/components/Button';
import { Tag } from '@/components/Tag';
import { OutboundNav } from '../OutboundNav';
import { dismissToast, dispatch, toast, useToasts, useWs } from './store';

/** Frame of every /outbound page: header with the global kill switch, sub-nav, content, toasts. The theme is app-wide (top bar, D57). */
export function OutboundFrame({ mode, killSwitch, canTurnOff, sentToday, children }: { mode: 'mock' | 'live' | 'error'; killSwitch: boolean; canTurnOff: boolean; sentToday: number; children: ReactNode }) {
  return (
    <div className="ob">
      <header className="ob-header">
        <div className="ob-header__row">
          <span className="ob-header__title">Outbound</span>
          {/* Drafts, replies and research are mock in every Apollo mode. */}
          <Tag tone="warning">Mock data</Tag>
          {mode !== 'mock' && <Tag tone="danger">{mode === 'live' ? 'Apollo live mode: not connected' : 'APOLLO_MODE is wrong'}</Tag>}
          <div className="ob-header__actions">
            <MockTools />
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
