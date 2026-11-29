/** Honest label for screens that are static mockups in the hackathon scope (PRODUCT.md "Hackathon scope"). */
export function StaticNotice({ what = 'This screen' }: { what?: string }) {
  return (
    <div role="note" className="card" style={{ background: 'var(--color-surface-muted)', fontSize: 13 }}>
      <strong className="strong">Static mockup (roadmap).</strong> {what} shows synthetic example content from the design, not live data. It is built after the hackathon.
    </div>
  );
}
