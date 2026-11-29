import type { CSSProperties, ReactNode } from 'react';

export type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral' | 'muted';

export function Tag({ tone = 'primary', children, style }: { tone?: Tone; children: ReactNode; style?: CSSProperties }) {
  return (
    <span className={`tag tag--${tone}`} style={style}>
      {children}
    </span>
  );
}
