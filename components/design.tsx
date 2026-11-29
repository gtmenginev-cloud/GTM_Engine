import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Primitives with the exact inline styles of design/screens/*.dc.html (card, h2, th, td, tag, btn), so data-driven
 * screens render like the mockups.
 */
export const S = {
  card: { background: '#fff', border: '1px solid rgba(60,66,87,.12)', borderRadius: 8 } as CSSProperties,
  h2: { font: '600 17px Montserrat,Inter,sans-serif', color: '#1a1f36', margin: 0 } as CSSProperties,
  muted: { fontSize: 13, color: '#68737d' } as CSSProperties,
  th: { fontSize: 12, fontWeight: 600, color: '#68737d', textAlign: 'left', padding: '8px 10px', background: '#f4f5f8' } as CSSProperties,
  td: { fontSize: 13, padding: 10, borderTop: '1px solid rgba(60,66,87,.08)', verticalAlign: 'top' } as CSSProperties,
  h1: { font: '700 24px/32px Montserrat,sans-serif', color: '#1a1f36', margin: 0 } as CSSProperties,
  main: { flex: 1, minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 1240, boxSizing: 'border-box' } as CSSProperties,
};

export const TONE: Record<string, [string, string]> = {
  Live: ['#eaf8f1', '#156b42'], Pass: ['#eaf8f1', '#156b42'], Review: ['#fff6e5', '#945b00'], Paused: ['#f4f5f8', '#4f566b'],
  Draft: ['#eef0ff', '#2530b0'], Warm: ['#eef0ff', '#2530b0'], Fail: ['#fdecec', '#b92525'], Done: ['#f4f5f8', '#4f566b'], None: ['#f4f5f8', '#68737d'],
  primary: ['#eef0ff', '#2530b0'], neutral: ['#f4f5f8', '#4f566b'], success: ['#eaf8f1', '#156b42'], warning: ['#fff6e5', '#945b00'], danger: ['#fdecec', '#b92525'],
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
  const bg = kind === 'primary' ? '#505cfd' : kind === 'soft' ? '#eef0ff' : kind === 'danger' ? '#fff' : '#eaecef';
  const fg = kind === 'primary' ? '#fff' : kind === 'soft' ? '#2530b0' : kind === 'danger' ? '#b92525' : '#1a1f36';
  const style: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: small ? 32 : 36, padding: '0 14px', borderRadius: 5, font: '600 13px Inter,sans-serif', border: kind === 'danger' ? '1px solid #d64545' : 0, cursor: disabled ? 'not-allowed' : 'pointer', background: bg, color: fg, opacity: disabled ? 0.55 : 1, whiteSpace: 'nowrap', textDecoration: 'none' };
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
export function Bar({ pct, color = '#505cfd', width }: { pct: number; color?: string; width?: number }) {
  return <div style={{ height: 6, background: '#eaecef', borderRadius: 3, width }}><div style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: 6, background: color, borderRadius: 3 }} /></div>;
}
