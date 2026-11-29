export const sources = [
  { key: 'outbound', label: 'Outbound', color: 'var(--color-source-outbound)' },
  { key: 'inbound', label: 'Inbound', color: 'var(--color-source-inbound)' },
  { key: 'referral', label: 'Referral', color: 'var(--color-source-referral)' },
  { key: 'partner', label: 'Partner', color: 'var(--color-source-partner)' },
] as const;

export type SourceKey = (typeof sources)[number]['key'];

/** A horizontal bar split by pipeline source. Values are fractions of `total`. */
export function SourceBar({
  values,
  total,
  height = 20,
  radius = 4,
}: {
  values: Record<SourceKey, number>;
  total: number;
  height?: number;
  radius?: number;
}) {
  return (
    <div className="track" style={{ display: 'flex', height, borderRadius: radius }}>
      {sources.map((s) => (
        <div key={s.key} title={s.label} style={{ width: `${(values[s.key] / total) * 100}%`, background: s.color }} />
      ))}
    </div>
  );
}

export function Swatch({ color }: { color: string }) {
  return <span className="swatch" style={{ background: color }} aria-hidden="true" />;
}
