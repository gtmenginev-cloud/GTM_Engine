import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { AppShell } from '../layout/AppShell';
import type { NavKey } from '../layout/Sidebar';
import { routes } from '../routes';

/** Stand-in for screens from the design that are not built yet. */
export function Placeholder({ title, active }: { title: string; active: NavKey }) {
  return (
    <AppShell
      active={active}
      home={routes.homeCampaign}
      person="Mauli"
      role="Campaigns and data"
      ask={{ context: title, question: `What should I know about ${title}?`, answer: 'This screen is not built yet.', sources: [], actions: [] }}
    >
      <PageHeader title={title} subtitle="This screen is in the design but not built yet." />
      <div className="card">
        <p style={{ margin: 0, fontSize: 14 }}>
          Coming in a later pass. <Link to={routes.start}>Back to all screens</Link>
        </p>
      </div>
    </AppShell>
  );
}
