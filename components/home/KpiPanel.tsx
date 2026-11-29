import { SectionCard } from '@/components/SectionCard';
import { FUNNEL, type KpiPanel as K } from '@/lib/kpi/funnel';

const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);

/** KPI 4 before and after. Counts come straight from `events` (tests/kpi.sql gives the same numbers). */
export function KpiPanel({ kpi }: { kpi: K }) {
  const tile = (label: string, value: string, note: string) => (
    <div className="card" style={{ padding: 14, flex: '1 1 180px' }}>
      <div className="muted-sm" style={{ fontWeight: 600 }}>{label}</div>
      <div style={{ font: '700 26px var(--font-display)', color: 'var(--color-heading)' }}>{value}</div>
      <div className="muted-sm">{note}</div>
    </div>
  );
  return (
    <SectionCard title="KPI: campaign to qualified outcome" subtitle={`Baseline: ${kpi.baselineCampaigns.join(', ') || 'past waves'} (researched by hand). Current: everything run through GTM Engine.`}>
      <div className="row" style={{ marginTop: 12, alignItems: 'stretch' }}>
        {tile('Qualified outcome per contacted, before', pct(kpi.baseline.conversion), `${kpi.baseline.counts['kpi.qualified_outcome']} of ${kpi.baseline.counts['kpi.contacted']} contacted`)}
        {tile('Qualified outcome per contacted, now', pct(kpi.current.conversion), `${kpi.current.counts['kpi.qualified_outcome']} of ${kpi.current.counts['kpi.contacted']} contacted`)}
        {tile('Engaged per contacted, before → now', `${pct(kpi.baseline.engagedRate)} → ${pct(kpi.current.engagedRate)}`, 'interested or later replies')}
        {tile('Research time per account', kpi.researchMinutesPerAccount === null ? 'n/a' : `${kpi.researchMinutesPerAccount} min`, 'agent, queue to finish')}
      </div>
      <div className="table-wrap" style={{ marginTop: 12 }}>
        <table className="table">
          <caption className="visually-hidden">Funnel counts before and after</caption>
          <thead><tr><th scope="col">Stage</th><th scope="col">Before (count)</th><th scope="col">Before (% of contacted)</th><th scope="col">Now (count)</th><th scope="col">Now (% of contacted)</th></tr></thead>
          <tbody>
            {FUNNEL.map((f) => {
              const b = kpi.baseline.counts[f.kind], c = kpi.current.counts[f.kind];
              const bc = kpi.baseline.counts['kpi.contacted'], cc = kpi.current.counts['kpi.contacted'];
              const after = FUNNEL.findIndex((x) => x.kind === 'kpi.contacted') <= FUNNEL.findIndex((x) => x.kind === f.kind);
              return (
                <tr key={f.kind}>
                  <th scope="row" style={{ textAlign: 'left', fontWeight: 600 }}>{f.label}</th>
                  <td>{b}</td><td>{after && bc ? pct(b / bc) : '-'}</td>
                  <td>{c}</td><td>{after && cc ? pct(c / cc) : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
