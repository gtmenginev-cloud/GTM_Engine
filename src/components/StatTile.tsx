import { Link } from 'react-router-dom';

/** Small clickable metric tile. `variant="card"` is a bordered white card, `"muted"` a grey fill. */
export function StatTile({
  label,
  value,
  note,
  to,
  variant = 'card',
  warn,
  valueSize = 24,
}: {
  label: string;
  value: string;
  note: string;
  to: string;
  variant?: 'card' | 'muted';
  warn?: boolean;
  valueSize?: number;
}) {
  const style =
    variant === 'card'
      ? { padding: 14 }
      : {
          display: 'block',
          padding: 12,
          borderRadius: 'var(--radius-md)',
          background: warn ? 'var(--color-warning-soft)' : 'var(--color-surface-muted)',
          color: 'var(--color-text)',
        };
  return (
    <Link to={to} className={variant === 'card' ? 'card stack' : undefined} style={{ gap: 4, ...style }}>
      <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)' }}>{label}</span>
      <span style={{ display: 'block', font: `700 ${valueSize}px var(--font-display)`, color: 'var(--color-heading)', margin: variant === 'muted' ? '4px 0' : 0 }}>
        {value}
      </span>
      <span style={{ display: 'block', fontSize: 12 }}>{note}</span>
    </Link>
  );
}
