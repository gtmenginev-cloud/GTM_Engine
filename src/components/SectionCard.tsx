import { useId, type CSSProperties, type ReactNode } from 'react';

/** White card with a Montserrat section heading, optional subtitle and right-side slot. */
export function SectionCard({
  title,
  subtitle,
  aside,
  children,
  style,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  style?: CSSProperties;
}) {
  const id = useId();
  return (
    <section className="card" aria-labelledby={id} style={style}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {aside}
      </div>
      {subtitle && (
        <p className="muted" style={{ margin: '4px 0 0' }}>
          {subtitle}
        </p>
      )}
      {children}
    </section>
  );
}
