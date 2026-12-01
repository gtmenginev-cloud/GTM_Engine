'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { setKillSwitch } from '@/lib/actions/system';
import { HOME_BY_ROLE, ROLE_LABEL, type Role } from '@/lib/auth/roles';
import './TopBar.css';

export type ShellUser = { fullName: string; email: string; roles: Role[] };

export function TopBar({
  user,
  offers,
  killSwitch,
  sentToday,
  onAsk,
  askBadge,
}: {
  user: ShellUser;
  offers: { id: string; name: string }[];
  killSwitch: boolean;
  sentToday: number;
  onAsk: () => void;
  /** Unread email and platform updates since the panel was last opened (DECISIONS D47). */
  askBadge?: { total: number; label: string };
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const menuRef = useRef<HTMLDivElement>(null);
  const canTurnOff = user.roles.includes('admin') || user.roles.includes('manager');
  const isAdmin = user.roles.includes('admin');

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menuOpen]);

  const toggle = () =>
    start(async () => {
      const r = await setKillSwitch(!killSwitch);
      setConfirm(false);
      if (!r.ok) setMsg(r.error);
      else if (r.on) setMsg(`Kill switch is ON. ${r.frozen} queued send${r.frozen === 1 ? '' : 's'} frozen. ${sentToday} already sent today cannot be recalled.`);
      else setMsg('Kill switch is off. Frozen sends stay frozen until re-approved.');
    });

  return (
    <header className="topbar">
      <label className="topbar__scope">
        Offering
        <select defaultValue="all" aria-label="Offering scope">
          <option value="all">All offerings</option>
          {offers.map((o) => (
            <option key={o.id} value={o.id}>{o.name}</option>
          ))}
        </select>
      </label>
      <form action="/crm/accounts" method="get" role="search" style={{ flex: '1 1 200px', maxWidth: 380, display: 'flex' }}>
        <input type="search" name="q" className="topbar__search" style={{ maxWidth: 'none', width: '100%' }} aria-label="Search accounts, people, deals, proof" placeholder="Search accounts, people, deals, proof" />
      </form>
      <div style={{ flex: 1 }} />
      <Button variant="soft" size="lg" onClick={onAsk} aria-label={askBadge?.label ?? 'Ask'}>
        Ask
        {!!askBadge?.total && <span className="topbar__askbadge" aria-hidden="true">{askBadge.total > 99 ? '99+' : askBadge.total}</span>}
      </Button>
      <button
        type="button"
        className={`btn btn--lg topbar__kill${killSwitch ? ' topbar__kill--on' : ''}`}
        aria-pressed={killSwitch}
        onClick={() => setConfirm(true)}
      >
        {killSwitch ? 'Kill switch ON' : 'Kill switch'}
      </button>
      <div ref={menuRef} style={{ position: 'relative' }}>
        <button type="button" className="topbar__person" aria-expanded={menuOpen} aria-haspopup="menu" onClick={() => setMenuOpen((o) => !o)}>
          <span aria-hidden="true" className="topbar__avatar">{user.fullName.slice(0, 2).toUpperCase()}</span>
          <span className="stack" style={{ alignItems: 'flex-start', lineHeight: '16px' }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-heading)' }}>{user.fullName}</span>
            <span className="muted-sm">{user.roles.map((r) => ROLE_LABEL[r]).join(', ') || 'No role'}</span>
          </span>
        </button>
        {menuOpen && (
          <div role="menu" className="topbar__menu">
            <div className="topbar__menu-label">{user.email}</div>
            {isAdmin && (
              <>
                <div className="topbar__menu-label">VIEW HOME AS (ADMIN)</div>
                {(Object.keys(HOME_BY_ROLE) as (keyof typeof HOME_BY_ROLE)[]).filter((r) => r !== 'design').map((r) => (
                  <Link key={r} role="menuitem" href={HOME_BY_ROLE[r]} className="topbar__menu-item" onClick={() => setMenuOpen(false)}>
                    {ROLE_LABEL[r]}
                  </Link>
                ))}
              </>
            )}
            <form action="/auth/signout" method="post">
              <button type="submit" role="menuitem" className="topbar__menu-item" style={{ width: '100%', textAlign: 'left', border: 0, background: 'none', cursor: 'pointer', font: 'inherit' }}>
                Sign out
              </button>
            </form>
          </div>
        )}
      </div>

      {confirm && (
        <div role="dialog" aria-modal="true" aria-labelledby="ks-title" className="modal-backdrop" onClick={() => setConfirm(false)}>
          <div className="modal card stack" style={{ gap: 12 }} onClick={(e) => e.stopPropagation()}>
            <h2 id="ks-title" className="section-title">{killSwitch ? 'Turn the kill switch off?' : 'Stop everything now?'}</h2>
            {killSwitch ? (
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
              <Button onClick={() => setConfirm(false)}>Cancel</Button>
              {(!killSwitch || canTurnOff) && (
                <Button variant={killSwitch ? 'primary' : 'danger-outline'} onClick={toggle} disabled={pending}>
                  {pending ? 'Working…' : killSwitch ? 'Turn off' : 'Turn on kill switch'}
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
    </header>
  );
}
