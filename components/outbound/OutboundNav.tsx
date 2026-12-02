'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';

const WORKSPACE = [
  [routes.outboundHome, 'Home'], [routes.outboundPeople, 'People'], [routes.outboundCompanies, 'Companies'], [routes.outboundLists, 'Lists'], [routes.outboundSequences, 'Sequences'],
  [routes.outboundApprovals, 'Approvals'], [routes.outboundReplies, 'Replies'], [routes.outboundTasks, 'Tasks'], [routes.outboundAnalytics, 'Analytics'],
] as const;
/** The live campaign engine from the earlier phases. */
const ENGINE = [[routes.outboundCampaigns, 'Campaigns'], [routes.outboundProspect, 'Prospect search'], [routes.outboundDeliverability, 'Deliverability']] as const;
const KNOWN: string[] = [...WORKSPACE, ...ENGINE].map(([h]) => h);

/** Outbound sub-navigation: the workspace screens, then the live engine screens. */
export function OutboundNav() {
  const p = usePathname();
  // Campaign detail is /outbound/<uuid>.
  const inCampaign = p !== routes.outboundHome && !KNOWN.some((h) => h !== routes.outboundHome && (p === h || p.startsWith(`${h}/`)));
  const link = ([href, label]: readonly [string, string]) => {
    const on = p === href || (href !== routes.outboundHome && p.startsWith(`${href}/`)) || (href === routes.outboundCampaigns && inCampaign);
    return <Link key={href} href={href} aria-current={on ? 'page' : undefined} className="ob-nav__link">{label}</Link>;
  };
  return (
    <nav aria-label="Outbound" className="ob-nav">
      {WORKSPACE.map(link)}
      <span className="ob-nav__divider" aria-hidden="true" />
      {ENGINE.map(link)}
    </nav>
  );
}
