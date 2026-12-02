import { fmtDate } from './format';

export type Series = { key: string; label: string; color: string };
/** Fixed order and colours (D58). Purple is skipped: too close to blue for colour-blind readers. */
export const OUTCOME_SERIES: Series[] = [
  { key: 'approved', label: 'Approved without edits', color: 'var(--viz-1)' },
  { key: 'edited', label: 'Edited, then approved', color: 'var(--viz-3)' },
  { key: 'rejected', label: 'Rejected', color: 'var(--viz-4)' },
];

export type ChartRow = { week: string } & Record<string, number | string>;
const n = (r: ChartRow, k: string) => Number(r[k] ?? 0);

/** Weekly columns, one stack per week. Every column can be focused and reads out its numbers; the table view has them all. */
export function Columns({ rows, series, height = 150, mini, label }: { rows: ChartRow[]; series: Series[]; height?: number; mini?: boolean; label: string }) {
  const total = (r: ChartRow) => series.reduce((s, x) => s + n(r, x.key), 0);
  const max = Math.max(1, ...rows.map(total));
  return (
    <>
      {series.length > 1 && <div className="ob-legend" aria-hidden="true">{series.map((s) => <span key={s.key}><span className="swatch" style={{ background: s.color }} />{s.label}</span>)}</div>}
      <ul className={`ob-chart${mini ? ' ob-chart--mini' : ''}`} aria-label={label}>
        {rows.map((r) => (
          <li key={r.week} className="ob-chart__col" tabIndex={0} aria-label={`Week of ${fmtDate(r.week)}: ${series.map((s) => `${s.label} ${n(r, s.key)}`).join(', ')}`}>
            <div className="ob-chart__plot" aria-hidden="true" style={{ height: height + 18 }}>
              {total(r) > 0 && <span className="ob-chart__val">{total(r)}</span>}
              <div className="ob-chart__bar">
                {[...series].reverse().filter((s) => n(r, s.key)).map((s) => <span key={s.key} style={{ background: s.color, height: (n(r, s.key) / max) * height }} />)}
              </div>
            </div>
            <span className="ob-chart__x" aria-hidden="true">{fmtDate(r.week)}</span>
            <span className="ob-chart__tip" aria-hidden="true">
              <b>Week of {fmtDate(r.week)}</b>
              {series.map((s) => <span key={s.key} style={{ display: 'block' }}><span className="swatch" style={{ background: s.color }} />{s.label}: <b>{n(r, s.key)}</b></span>)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
