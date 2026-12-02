import Link from 'next/link';
import { Bar, CAMPAIGN_STATUS, Pill, S } from '@/components/design';
import { NewCampaignButton } from '@/components/outbound/NewCampaign';
import { OutboundNav } from '@/components/outbound/OutboundNav';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { listCampaigns } from '@/lib/outbound/queries';
import { campaignPath } from '@/lib/routes';

export const metadata = { title: 'Outbound · GTM Engine' };

/** Outbound campaigns (design/screens/Outbound-Campaigns.dc.html). Credits are shown to Admins only. */
export default async function CampaignsPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const showCosts = can.seeCosts(user.roles);
  const [rows, { data: offers }, { data: tops }] = await Promise.all([
    listCampaigns(supabase, { withCosts: showCosts ? createAdminClient() : null }),
    supabase.from('offers').select('id, name').eq('active', true).order('code'),
    supabase.from('campaigns').select('id, name, offer_id').is('parent_campaign_id', null),
  ]);
  const shown = rows.filter((r) => r.status !== 'done' && !(r.hasChildren && r.accounts === 0));
  const partner = (r: (typeof rows)[number]) => r.channels === 'Partner';
  const sending = (r: (typeof rows)[number]) => partner(r) ? 'partner' : r.status === 'paused' ? 'stopped' : r.inSequence ? `${r.inSequence} in sequence` : r.sent ? `${r.sent} contacted` : 'not started';
  const dash = (r: (typeof rows)[number], v: number) => (r.sent === 0 && !partner(r) && r.status !== 'paused' ? '-' : String(v));
  const H = ['Campaign', 'Research', 'Gates passed', 'Sending', 'Interested', 'Meetings', 'SQLs', ...(showCosts ? ['Credits used'] : []), 'Status'];
  return (
    <main style={S.main}>
      <h1 style={S.h1}>Outbound</h1>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: -6 }}>
        <OutboundNav />
        {can.operate(user.roles) && <NewCampaignButton offers={offers ?? []} parents={tops ?? []} />}
      </div>
      <div className="card" style={{ ...S.card, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
          <thead><tr>{H.map((h) => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td style={S.td}><Link href={campaignPath(r.id)} style={{ fontWeight: 600 }}>{r.name}</Link><div style={{ ...S.muted, fontSize: 12 }}>{r.offerName} · {r.ownerName?.split(' ')[0] ?? (partner(r) ? 'Partner A' : 'unassigned')} · {r.channels ?? 'Email'}</div></td>
                <td style={S.td}>{partner(r) ? 'n/a' : `${r.researched} of ${r.accounts}`}<div style={{ marginTop: 6 }}><Bar pct={partner(r) || !r.accounts ? 0 : (r.researched / r.accounts) * 100} width={80} /></div></td>
                <td style={S.td}>{r.gatesPassed}</td>
                <td style={S.td}>{sending(r)}</td>
                <td style={S.td}>{dash(r, r.interested)}</td>
                <td style={S.td}>{dash(r, r.meetings)}</td>
                <td style={{ ...S.td, fontWeight: 600, color: 'var(--color-heading)' }}>{dash(r, r.sqls)}</td>
                {showCosts && <td style={S.td}>{r.credits?.toLocaleString()}</td>}
                <td style={S.td}><Pill tone={CAMPAIGN_STATUS[r.status]}>{CAMPAIGN_STATUS[r.status] ?? r.status}</Pill></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ ...S.muted, margin: 0 }}>Opens and clicks are not shown: email security scanners inflate them. Interested replies, meetings and SQLs are the measures.</p>
    </main>
  );
}
