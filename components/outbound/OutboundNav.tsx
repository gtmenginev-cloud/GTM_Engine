'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [['/outbound', 'Campaigns'], ['/outbound/prospects', 'Prospect search'], ['/outbound/tasks', 'Tasks'], ['/outbound/sequences', 'Sequences'], ['/outbound/deliverability', 'Deliverability']] as const;

/** Outbound sub-navigation from design/screens/Outbound-Campaigns.dc.html. */
export function OutboundNav() {
  const p = usePathname();
  return (
    <nav aria-label="Outbound" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {TABS.map(([href, label]) => {
        const on = href === '/outbound' ? p === '/outbound' : p.startsWith(href);
        return <Link key={href} href={href} aria-current={on ? 'page' : undefined} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 32, padding: '0 14px', borderRadius: 5, font: '600 13px Inter,sans-serif', background: on ? 'var(--color-primary-soft)' : 'var(--color-surface-muted)', color: on ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)' }}>{label}</Link>;
      })}
    </nav>
  );
}
