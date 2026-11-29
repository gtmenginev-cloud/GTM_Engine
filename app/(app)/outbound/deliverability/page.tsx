import { Card, Pill, S } from '@/components/design';
import { OutboundNav } from '@/components/outbound/OutboundNav';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { loadDeliverability } from '@/lib/gates/run';

export const metadata = { title: 'Deliverability · GTM Engine' };

/** Sender mailboxes with daily cap, sends today and bounce rate (Gate 7 and the caps guard read the same numbers). */
export default async function DeliverabilityPage() {
  await requireUser();
  const db = await createClient();
  const { data: boxes } = await db.from('mailboxes').select('id, address, provider, daily_cap, bounce_threshold, status');
  const rows = await Promise.all((boxes ?? []).map(async (b) => ({ b, d: await loadDeliverability(db, b.id) })));
  return (
    <main style={S.main}>
      <h1 style={S.h1}>Outbound</h1>
      <div style={{ marginTop: -6 }}><OutboundNav /></div>
      <Card title="Sender mailboxes" sub="Over the daily cap or the bounce threshold, sends stop (circuit breaker). During the hackathon every send goes to the test mailbox.">
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
          <thead><tr>{['Mailbox', 'Provider', 'Sent today', 'Daily cap', 'Bounce rate (30 days)', 'Status'].map((h) => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map(({ b, d }) => (
              <tr key={b.id}>
                <td style={S.td}>{b.address}</td><td style={S.td}>{b.provider === 'graph' ? 'Microsoft 365' : 'Google Workspace'}</td>
                <td style={S.td}>{d.sentToday}</td><td style={S.td}>{b.daily_cap}</td>
                <td style={S.td}>{(d.bounceRate * 100).toFixed(1)}% <span style={S.muted}>(limit {(Number(b.bounce_threshold) * 100).toFixed(0)}%)</span></td>
                <td style={S.td}><Pill tone={b.status === 'active' ? 'Live' : 'Paused'}>{b.status === 'active' ? 'Active' : b.status}</Pill></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </main>
  );
}
