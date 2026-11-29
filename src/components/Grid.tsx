import type { CSSProperties, ReactNode } from 'react';

/** Responsive auto-fit grid: columns are at least `min` px wide. */
export function Grid({ min, gap = 16, children, style }: { min: number; gap?: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fit, minmax(min(${min}px, 100%), 1fr))`,
        gap,
        alignItems: 'start',
        ...style,
      }}
    >
      {children}
    </div>
  );
}
