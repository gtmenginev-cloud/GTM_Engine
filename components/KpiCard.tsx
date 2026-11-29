import type { ReactNode } from 'react';

export type KpiStatus = 'good' | 'warn' | 'neutral';

const noteColor: Record<KpiStatus, string> = {
  good: 'var(--color-success)',
  warn: 'var(--color-warning)',
  neutral: 'var(--color-text-secondary)',
};

/** Headline metric: label, big value with optional "of", optional progress bar, status note. */
export function KpiCard({
  label,
  value,
  of,
  progress,
  note,
  status = 'good',
}: {
  label: string;
  value: ReactNode;
  of?: string;
  progress?: number;
  note: string;
  status?: KpiStatus;
}) {
  return (
    <div className="card stack" style={{ gap: 6 }}>
      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)' }}>{label}</span>
      <span style={{ font: '700 30px var(--font-display)', color: 'var(--color-heading)' }}>
        {value}{' '}
        {of && <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-muted)' }}>{of}</span>}
      </span>
      {progress !== undefined && (
        <div style={{ height: 6, background: 'var(--color-surface-strong)', borderRadius: 3 }}>
          <div
            style={{
              width: `${progress}%`,
              height: 6,
              borderRadius: 3,
              background: status === 'warn' ? 'var(--color-warning-accent)' : 'var(--color-primary)',
            }}
          />
        </div>
      )}
      <span style={{ fontSize: 12, fontWeight: 600, color: noteColor[status] }}>{note}</span>
    </div>
  );
}
