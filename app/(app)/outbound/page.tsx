import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { NewCampaignButton } from '@/components/outbound/NewCampaign';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { listCampaigns } from '@/lib/outbound/queries';
import { campaignPath, routes } from '@/lib/routes';

export const metadata = { title: 'Outbound campaigns · GTM Engine' };

export default async function CampaignsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const showCosts = can.seeCosts(user.roles);
  const [rows, { data: offers }, { data: tops }] = await Promise.all([
    listCampaigns(supabase, { withCosts: showCosts ? createAdminClient() : null }),
    supabase.from('offers').select('id, name').eq('active', true).order('code'),
    supabase.from('campaigns').select('id, name, offer_id').is('parent_campaign_id', null),
  ]);

  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader
        title="Outbound campaigns"
        subtitle="Every campaign researches its accounts, gates them, and drafts to the Inbox. Nothing sends without approval."
        actions={
          <>
            <Link className="btn btn--secondary" href={routes.outboundProspect}>Prospect search</Link>
            {can.operate(user.roles) && <NewCampaignButton offers={offers ?? []} parents={tops ?? []} />}
          </>
        }
      />
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Campaign</th><th scope="col">Researched</th><th scope="col">Gates passed</th><th scope="col">Sent</th>
              <th scope="col">Interested</th><th scope="col">Meetings</th><th scope="col">SQLs</th>{showCosts && <th scope="col">Credits used</th>}<th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={campaignPath(r.id)} style={{ fontWeight: 600 }}>{r.name}</Link>
                  <div className="crumbs">{r.breadcrumb.map((b, i) => <span key={i}>{b}</span>)}{r.ownerName ? ` · ${r.ownerName}` : ''}</div>
                </td>
                <td>{r.researched} of {r.accounts}</td>
                <td>{r.gatesPassed}</td>
                <td>{r.sent}</td>
                <td>{r.interested}</td>
                <td>{r.meetings}</td>
                <td>{r.sqls}</td>
                {showCosts && <td>{r.credits?.toLocaleString()}</td>}
                <td><StatusBadge status={r.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted-sm" style={{ margin: 0 }}>Opens and clicks are not shown: email security scanners inflate them. Interested replies, meetings and SQLs are the measures.</p>
    </main>
  );
}
