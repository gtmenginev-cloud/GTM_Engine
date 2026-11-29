import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/Button';
import { people } from '../data/people';
import './TopBar.css';

const offerings = ['All offerings', 'A3 AI-First Testing', 'A4 OutSystems Exit', 'B1 Assess readiness', 'B3 Build an agent'];

export function TopBar({
  person,
  role,
  scope = 'All offerings',
  onAsk,
}: {
  person: string;
  role: string;
  scope?: string;
  onAsk: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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
        <select defaultValue={scope}>
          {offerings.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </label>
      <input
        type="search"
        className="topbar__search"
        aria-label="Search accounts, people, deals, proof"
        placeholder="Search accounts, people, deals, proof"
      />
      <div style={{ flex: 1 }} />
      <Button variant="soft" size="lg" onClick={onAsk}>
        Ask
      </Button>
      <button type="button" className="btn btn--lg topbar__kill">
        Kill switch
      </button>
      <div ref={menuRef} style={{ position: 'relative' }}>
        <button
          type="button"
          className="topbar__person"
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span aria-hidden="true" className="topbar__avatar">
            {person.slice(0, 2).toUpperCase()}
          </span>
          <span className="stack" style={{ alignItems: 'flex-start', lineHeight: '16px' }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-heading)' }}>{person}</span>
            <span className="muted-sm">{role}</span>
          </span>
        </button>
        {menuOpen && (
          <div role="menu" className="topbar__menu">
            <div className="topbar__menu-label">VIEW HOME AS</div>
            {people.map((p) => (
              <Link key={p.home} role="menuitem" to={p.home} className="topbar__menu-item" onClick={() => setMenuOpen(false)}>
                {p.menuLabel}
              </Link>
            ))}
          </div>
        )}
      </div>
    </header>
  );
}
