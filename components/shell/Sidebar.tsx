'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { routes } from '@/lib/routes';
import { STATIC_HOME } from '@/lib/demo/static-engines';
import { Logo } from './Logo';
import './Sidebar.css';

type Item = { label: string; href: string; match: (p: string) => boolean; badge?: number; alert?: boolean };

export type SidebarCounts = { inbox: number; brainAlerts: number };
export type CreditsSummary = { apolloUsed: number; apolloLimit: number; firecrawlUsed: number; firecrawlLimit: number; geminiUsd: number; geminiLimitUsd: number };

export function Sidebar({ home, counts, credits }: { home: string; counts: SidebarCounts; credits: CreditsSummary | null }) {
  const p = usePathname();
  const groups: { label: string; items: Item[] }[] = [
    {
      label: '',
      items: [
        { label: 'Home', href: home, match: (x) => x.startsWith('/home') },
        { label: 'Inbox', href: routes.inbox, match: (x) => x.startsWith('/inbox'), badge: counts.inbox },
      ],
    },
    {
      label: 'ENGINES',
      items: [
        { label: 'Content Studio', href: routes.contentStudio, match: (x) => x.startsWith('/content') },
        // Inbound and Referrals are static roadmap screens (D42); their badges match those screens' sample data.
        { label: 'Inbound', href: routes.inbound, match: (x) => x.startsWith('/inbound'), badge: STATIC_HOME.sidebarBadges.inbound },
        { label: 'Outbound', href: routes.outboundCampaigns, match: (x) => x.startsWith('/outbound') },
        { label: 'Referrals', href: routes.referrals, match: (x) => x.startsWith('/referrals'), badge: STATIC_HOME.sidebarBadges.referrals },
      ],
    },
    {
      label: 'CRM',
      items: [
        { label: 'Accounts', href: routes.crmAccounts, match: (x) => x.startsWith('/crm/accounts') },
        { label: 'People', href: routes.crmPeople, match: (x) => x.startsWith('/crm/people') },
        { label: 'Deals', href: routes.crmPipeline, match: (x) => x.startsWith('/crm/deals') },
      ],
    },
    {
      label: 'BRAIN',
      items: [
        { label: 'Offerings and proof', href: routes.brain, match: (x) => x === '/brain', badge: counts.brainAlerts, alert: true },
        { label: 'ICPs and competitors', href: routes.brainMarket, match: (x) => x.startsWith('/brain/market') },
      ],
    },
    {
      label: 'ADMIN',
      items: [
        { label: 'Integrations', href: routes.adminIntegrations, match: (x) => x.startsWith('/admin/integrations') },
        { label: 'Guardrails and evals', href: routes.adminGuardrails, match: (x) => x.startsWith('/admin/guardrails') },
      ],
    },
  ];

  return (
    <nav aria-label="Main" className="sidebar">
      <Link href={home} className="sidebar__brand">
        <Logo size={28} />
        <span className="stack">
          <span className="sidebar__brand-name">GTM Engine</span>
          <span className="sidebar__brand-org">Indexnine</span>
        </span>
      </Link>
      {groups.map((g, gi) => (
        <div key={g.label || gi} className="stack" style={{ gap: 2 }}>
          {g.label && <div className="sidebar__group">{g.label}</div>}
          {g.items.map((it) => (
            <Link key={it.label} href={it.href} className="sidebar__item" aria-current={it.match(p) ? 'page' : undefined}>
              <span>{it.label}</span>
              {!!it.badge && (
                <span className={`sidebar__badge${it.alert ? ' sidebar__badge--alert' : ''}`} aria-label={`${it.badge} ${it.alert ? 'alerts' : 'waiting'}`}>
                  {it.badge}
                </span>
              )}
            </Link>
          ))}
        </div>
      ))}
      {credits && (
        <div className="sidebar__credits">
          <strong className="strong">Apollo credits</strong> · admins only
          <br />
          {(credits.apolloLimit - credits.apolloUsed).toLocaleString()} of {credits.apolloLimit.toLocaleString()} left · this month
          <br />
          {credits.apolloUsed.toLocaleString()} used
          <div style={{ marginTop: 6 }}>Firecrawl {credits.firecrawlUsed.toLocaleString()} of {credits.firecrawlLimit.toLocaleString()} · Gemini ${credits.geminiUsd.toFixed(2)} of ${credits.geminiLimitUsd.toFixed(0)}</div>
        </div>
      )}
    </nav>
  );
}
