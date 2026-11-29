import { Link } from 'react-router-dom';
import { routes } from '../routes';
import { Logo } from './Logo';
import './Sidebar.css';

export type NavKey =
  | 'home' | 'inbox'
  | 'content' | 'inbound' | 'outbound' | 'referrals'
  | 'accounts' | 'people' | 'deals'
  | 'brain' | 'market'
  | 'integrations' | 'guardrails';

type Item = { key: NavKey; label: string; to: string; badge?: string; alert?: boolean };

function groups(home: string): { label: string; items: Item[] }[] {
  return [
    {
      label: '',
      items: [
        { key: 'home', label: 'Home', to: home },
        { key: 'inbox', label: 'Inbox', to: routes.inbox, badge: '14' },
      ],
    },
    {
      label: 'ENGINES',
      items: [
        { key: 'content', label: 'Content Studio', to: routes.contentStudio },
        { key: 'inbound', label: 'Inbound', to: routes.inbound, badge: '3' },
        { key: 'outbound', label: 'Outbound', to: routes.outboundCampaigns },
        { key: 'referrals', label: 'Referrals', to: routes.referrals, badge: '2' },
      ],
    },
    {
      label: 'CRM',
      items: [
        { key: 'accounts', label: 'Accounts', to: routes.crmAccounts },
        { key: 'people', label: 'People', to: routes.crmAccounts },
        { key: 'deals', label: 'Deals', to: routes.crmPipeline },
      ],
    },
    {
      label: 'BRAIN',
      items: [
        { key: 'brain', label: 'Offerings and proof', to: routes.brain, badge: '2', alert: true },
        { key: 'market', label: 'ICPs and competitors', to: routes.brain },
      ],
    },
    {
      label: 'ADMIN',
      items: [
        { key: 'integrations', label: 'Integrations', to: routes.adminIntegrations },
        { key: 'guardrails', label: 'Guardrails and evals', to: routes.adminIntegrations },
      ],
    },
  ];
}

export function Sidebar({ active, home, showCredits }: { active: NavKey; home: string; showCredits: boolean }) {
  return (
    <nav aria-label="Main" className="sidebar">
      <Link to={routes.start} className="sidebar__brand">
        <Logo size={28} />
        <span className="stack">
          <span className="sidebar__brand-name">GTM Engine</span>
          <span className="sidebar__brand-org">Indexnine</span>
        </span>
      </Link>
      {groups(home).map((g, gi) => (
        <div key={g.label || gi} className="stack" style={{ gap: 2 }}>
          {g.label && <div className="sidebar__group">{g.label}</div>}
          {g.items.map((it) => (
            <Link
              key={it.key}
              to={it.to}
              className="sidebar__item"
              aria-current={it.key === active ? 'page' : undefined}
            >
              <span>{it.label}</span>
              {it.badge && (
                <span className={`sidebar__badge${it.alert ? ' sidebar__badge--alert' : ''}`}>{it.badge}</span>
              )}
            </Link>
          ))}
        </div>
      ))}
      {showCredits && (
        <div className="sidebar__credits">
          <strong className="strong">Apollo credits</strong> · admins only
          <br />
          34,820 of 48,000 left · this month 1,180 used
        </div>
      )}
    </nav>
  );
}
