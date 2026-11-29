import type { ReactNode } from 'react';

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="row-between" style={{ alignItems: 'flex-end' }}>
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && (
          <p className="muted" style={{ margin: '4px 0 0' }}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{actions}</div>}
    </div>
  );
}
