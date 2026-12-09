'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { HOME_BY_ROLE, ROLE_LABEL, type Role } from '@/lib/auth/roles';
import { KillSwitch } from './KillSwitch';
import { ThemeToggle } from './ThemeToggle';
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
      <ThemeToggle />
      <KillSwitch on={killSwitch} canTurnOff={canTurnOff} sentToday={sentToday} />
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
    </header>
  );
}
