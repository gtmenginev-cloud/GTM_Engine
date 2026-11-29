export function Logo({ size }: { size: number }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: size > 32 ? 8 : 6,
        background: 'var(--color-primary)',
        color: '#fff',
        font: `700 ${Math.round(size * 0.44)}px var(--font-display)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      i9
    </span>
  );
}
