import Link from 'next/link';

/** Link-based tabs (state in the URL so tabs are shareable). */
export function Tabs({ tabs, active, base }: { tabs: { key: string; label: string }[]; active: string; base: string }) {
  return (
    <nav aria-label="Sections" className="tabs">
      {tabs.map((t) => (
        <Link key={t.key} href={`${base}?tab=${t.key}`} className="tabs__tab" aria-current={t.key === active ? 'page' : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
