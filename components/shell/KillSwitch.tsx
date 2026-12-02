'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { setKillSwitch } from '@/lib/actions/system';

/**
 * The one global kill switch (`system_state.kill_switch`): trigger, confirm dialog and result message. Used by the top bar
 * (button) and the Outbound header (switch), so both always control and show the same real flag.
 */
export function KillSwitch({ on, canTurnOff, sentToday, variant = 'button' }: { on: boolean; canTurnOff: boolean; sentToday: number; variant?: 'button' | 'switch' }) {
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const toggle = () =>
    start(async () => {
      const r = await setKillSwitch(!on);
      setConfirm(false);
      if (!r.ok) setMsg(r.error);
      else if (r.on) setMsg(`Kill switch is ON. ${r.frozen} queued send${r.frozen === 1 ? '' : 's'} frozen. ${sentToday} already sent today cannot be recalled.`);
      else setMsg('Kill switch is off. Frozen sends stay frozen until re-approved.');
    });

  return (
    <>
      {variant === 'button' ? (
        <button type="button" className={`btn btn--lg topbar__kill${on ? ' topbar__kill--on' : ''}`} aria-pressed={on} onClick={() => setConfirm(true)}>
          {on ? 'Kill switch ON' : 'Kill switch'}
        </button>
      ) : (
        <button type="button" role="switch" aria-checked={on} aria-label="Kill switch: stop all sending and background jobs" className="ob-switch ob-switch--danger" onClick={() => setConfirm(true)}>
          <span className="ob-switch__track" aria-hidden="true"><span className="ob-switch__thumb" /></span>
          <span>Kill switch {on ? 'on' : 'off'}</span>
        </button>
      )}

      {confirm && (
        <div role="dialog" aria-modal="true" aria-labelledby={`ks-title-${variant}`} className="modal-backdrop" onClick={() => setConfirm(false)} onKeyDown={(e) => e.key === 'Escape' && setConfirm(false)}>
          <div className="modal card stack" style={{ gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <h2 id={`ks-title-${variant}`} className="section-title">{on ? 'Turn the kill switch off?' : 'Stop everything now?'}</h2>
            {on ? (
              <p className="muted" style={{ margin: 0 }}>
                {canTurnOff
                  ? 'Sends and background jobs can resume. Sends that were frozen stay frozen until someone re-approves them.'
                  : 'Only an admin or the marketing manager can turn the kill switch off.'}
              </p>
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                All queued sends freeze and no new email leaves. {sentToday} message{sentToday === 1 ? ' was' : 's were'} already sent today and cannot be recalled. This is logged with your name.
              </p>
            )}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button onClick={() => setConfirm(false)} autoFocus>Cancel</Button>
              {(!on || canTurnOff) && (
                <Button variant={on ? 'primary' : 'danger-outline'} onClick={toggle} disabled={pending}>
                  {pending ? 'Working…' : on ? 'Turn off' : 'Turn on kill switch'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {msg && (
        <div role="status" className="toast" onClick={() => setMsg(null)}>
          {msg} <button type="button" className="toast__close" aria-label="Dismiss">×</button>
        </div>
      )}
    </>
  );
}
