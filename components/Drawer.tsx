'use client';

import { useEffect, type ReactNode } from 'react';

export function Drawer({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside role="dialog" aria-modal="true" className="drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
          <h2 className="section-title" style={{ margin: 0 }}>{title}</h2>
          <button type="button" className="ask__close" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {children}
      </aside>
    </div>
  );
}
