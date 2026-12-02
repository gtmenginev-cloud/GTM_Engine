import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Primitives with the exact inline styles of design/screens/*.dc.html (card, h2, th, td, tag, btn), so data-driven
 * screens render like the mockups. Colours are tokens with the mockups' values (styles/tokens.css), so they follow the theme.
 */
export const S = {
  card: { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8 } as CSSProperties,
  h2: { font: '600 17px Montserrat,Inter,sans-serif', color: 'var(--color-heading)', margin: 0 } as CSSProperties,
  muted: { fontSize: 13, color: 'var(--color-text-muted)' } as CSSProperties,
  th: { fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textAlign: 'left', padding: '8px 10px', background: 'var(--color-surface-muted)' } as CSSProperties,
  td: { fontSize: 13, padding: 10, borderTop: '1px solid var(--color-divider)', verticalAlign: 'top' } as CSSProperties,
  h1: { font: '700 24px/32px Montserrat,sans-serif', color: 'var(--color-heading)', margin: 0 } as CSSProperties,
  main: { flex: 1, minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 1240, boxSizing: 'border-box' } as CSSProperties,
};

export const TONE: Record<string, [string, string]> = {
  Live: ['var(--color-success-soft)', 'var(--color-success)'], Pass: ['var(--color-success-soft)', 'var(--color-success)'], Review: ['var(--color-warning-soft)', 'var(--color-warning)'], Paused: ['var(--color-surface-muted)', 'var(--color-text-secondary)'],
  Draft: ['var(--color-primary-soft)', 'var(--color-primary-strong)'], Warm: ['var(--color-primary-soft)', 'var(--color-primary-strong)'], Fail: ['var(--color-danger-soft)', 'var(--color-danger)'], Done: ['var(--color-surface-muted)', 'var(--color-text-secondary)'], None: ['var(--color-surface-muted)', 'var(--color-text-muted)'],
  primary: ['var(--color-primary-soft)', 'var(--color-primary-strong)'], neutral: ['var(--color-surface-muted)', 'var(--color-text-secondary)'], success: ['var(--color-success-soft)', 'var(--color-success)'], warning: ['var(--color-warning-soft)', 'var(--color-warning)'], danger: ['var(--color-danger-soft)', 'var(--color-danger)'],
};
export const CAMPAIGN_STATUS: Record<string, string> = { active: 'Live', review: 'Review', draft: 'Draft', paused: 'Paused', done: 'Done' };

export function Pill({ tone = 'primary', children, style }: { tone?: string; children: ReactNode; style?: CSSProperties }) {
  const [bg, fg] = TONE[tone] ?? TONE.primary;
  return <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: bg, color: fg, whiteSpace: 'nowrap', ...style }}>{children}</span>;
}

export function Card({ title, aside, sub, children, style, id }: { title?: ReactNode; aside?: ReactNode; sub?: ReactNode; children?: ReactNode; style?: CSSProperties; id?: string }) {
  return (
    <section className="card" aria-labelledby={id} style={{ ...S.card, padding: 16, ...style }}>
      {title && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <h2 id={id} style={S.h2}>{title}</h2>
          {aside}
        </div>
      )}
      {sub && <p style={{ ...S.muted, margin: '4px 0 0' }}>{sub}</p>}
      {children}
    </section>
  );
}

export function Btn({ href, kind = 'secondary', children, small, onClick, disabled, type = 'button', target }: { href?: string; kind?: 'primary' | 'secondary' | 'soft' | 'danger'; children: ReactNode; small?: boolean; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; target?: string }) {
  const bg = kind === 'primary' ? 'var(--color-primary)' : kind === 'soft' ? 'var(--color-primary-soft)' : kind === 'danger' ? 'var(--color-surface)' : 'var(--color-surface-strong)';
  const fg = kind === 'primary' ? '#fff' : kind === 'soft' ? 'var(--color-primary-strong)' : kind === 'danger' ? 'var(--color-danger)' : 'var(--color-heading)';
  const style: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: small ? 32 : 36, padding: '0 14px', borderRadius: 5, font: '600 13px Inter,sans-serif', border: kind === 'danger' ? '1px solid var(--color-danger-accent)' : 0, cursor: disabled ? 'not-allowed' : 'pointer', background: bg, color: fg, opacity: disabled ? 0.55 : 1, whiteSpace: 'nowrap', textDecoration: 'none' };
  if (href) return <Link href={href} style={style} target={target}>{children}</Link>;
  return <button type={type} style={style} onClick={onClick} disabled={disabled}>{children}</button>;
}

export function PageTitle({ title, sub, actions, tag }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; tag?: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
      <div>
        <h1 style={S.h1}>{title}</h1>
        {sub && <p style={{ ...S.muted, margin: '4px 0 0' }}>{sub}</p>}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{tag}{actions}</div>
    </div>
  );
}

export const SampleTag = () => <Pill tone="warning">Sample data</Pill>;

/** Thin progress bar used in KPI tiles and the campaigns list. */
export function Bar({ pct, color = 'var(--color-primary)', width }: { pct: number; color?: string; width?: number }) {
  return <div style={{ height: 6, background: 'var(--color-surface-strong)', borderRadius: 3, width }}><div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: 6, background: color, borderRadius: 3 }} /></div>;
}
