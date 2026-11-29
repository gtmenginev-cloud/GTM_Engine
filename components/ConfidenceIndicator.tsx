/** Confidence 0-100 with a word, so it never relies on colour alone. */
export function ConfidenceIndicator({ value }: { value: number }) {
  const level = value >= 80 ? 'High' : value >= 60 ? 'Medium' : value > 0 ? 'Low' : 'None';
  const tone = value >= 80 ? 'var(--color-success)' : value >= 60 ? 'var(--color-info-accent)' : value > 0 ? 'var(--color-warning)' : 'var(--color-text-muted)';
  return (
    <span style={{ fontSize: 12, color: tone, fontWeight: 600, whiteSpace: 'nowrap' }} title={`Confidence ${value} of 100`}>
      {level} · {value}
    </span>
  );
}
