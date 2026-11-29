import { Link } from 'react-router-dom';
import { Grid } from '../components/Grid';
import { Logo } from '../layout/Logo';
import { routes } from '../routes';

const roles = [
  { name: 'Neeraj', note: 'Marketing manager: targets, leaks, decisions', to: routes.homeManager },
  { name: 'Mauli', note: 'Campaigns and data: task queue, signals, CRM health', to: routes.homeCampaign },
  { name: 'Sanket', note: 'Content and search: pipeline, AI visibility, pages', to: routes.homeContent },
  { name: 'Seller', note: 'Meetings with pre-reads, deals at risk, clients', to: routes.homeSeller },
  { name: 'Leadership', note: 'Pipeline by source, approvals, top deals', to: routes.homeLeadership },
];

const screens = [
  { name: 'Inbox', note: 'Approve drafts with evidence and guard checks', to: routes.inbox },
  { name: 'Outbound · Campaigns', note: 'All campaigns, results, new-campaign flow', to: routes.outboundCampaigns },
  { name: 'Outbound · Campaign detail', note: 'Research table, 7 gates, sequence, results', to: routes.outboundCampaign },
  { name: 'Outbound · Prospect search', note: 'Apollo search with credit cost before enrich', to: routes.outboundProspect },
  { name: 'Inbound', note: 'Leads inbox, AI visibility (Semrush), pages, Concierge', to: routes.inbound },
  { name: 'Content Studio', note: 'Board, draft from a voice note, calendar', to: routes.contentStudio },
  { name: 'Referrals', note: 'Asks and intros board, partners, champions', to: routes.referrals },
  { name: 'CRM · Accounts', note: 'Lifecycle tags, owners, locks, data health', to: routes.crmAccounts },
  { name: 'CRM · Account record', note: 'Brief, timeline, committee, BANTT, Ask open', to: routes.crmAccount },
  { name: 'CRM · Deals', note: 'Pipeline by stage with health flags', to: routes.crmPipeline },
  { name: 'Brain · Proof vault', note: 'Proof with sources, stale and conflicted items', to: routes.brain },
  { name: 'Admin', note: 'Apollo, Semrush, Google, Microsoft 365, autonomy levels', to: routes.adminIntegrations },
];

function LinkCard({ name, note, to }: { name: string; note: string; to: string }) {
  return (
    <Link className="card" to={to}>
      <strong className="strong">{name}</strong>
      <br />
      <span style={{ fontSize: 13 }}>{note}</span>
    </Link>
  );
}

export function Start() {
  return (
    <main style={{ maxWidth: 1200, margin: '0 auto', padding: '48px 24px', display: 'flex', flexDirection: 'column', gap: 32 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Logo size={44} />
        <div>
          <h1 style={{ font: '700 32px/40px var(--font-display)' }}>GTM Engine</h1>
          <p style={{ margin: '2px 0 0', fontSize: 15, color: 'var(--color-text-muted)' }}>
            Four engines, one self-updating CRM, one Brain, and Ask on every screen. Clickable prototype with synthetic
            sample data.
          </p>
        </div>
      </div>

      <section aria-labelledby="start-roles">
        <h2 id="start-roles" style={{ font: '600 18px var(--font-display)', margin: '0 0 12px' }}>
          Start from a role
        </h2>
        <Grid min={210} gap={12} style={{ alignItems: 'stretch' }}>
          {roles.map((r) => (
            <LinkCard key={r.name} {...r} />
          ))}
        </Grid>
      </section>

      <section aria-labelledby="start-screens">
        <h2 id="start-screens" style={{ font: '600 18px var(--font-display)', margin: '0 0 12px' }}>
          Screens
        </h2>
        <Grid min={260} gap={12} style={{ alignItems: 'stretch' }}>
          {screens.map((s) => (
            <LinkCard key={s.name} {...s} />
          ))}
        </Grid>
      </section>
      <p className="muted" style={{ margin: 0 }}>
        All companies, people and numbers are synthetic, for design review only.
      </p>
    </main>
  );
}
