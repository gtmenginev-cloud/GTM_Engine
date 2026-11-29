import Link from 'next/link';
import { Card, S } from '@/components/design';
import { OutboundNav } from '@/components/outbound/OutboundNav';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { campaignPath } from '@/lib/routes';

export const metadata = { title: 'Sequences · GTM Engine' };

export default async function SequencesPage() {
  await requireUser();
  const db = await createClient();
  const { data: seqs } = await db.from('sequences').select('id, name, campaign_id, campaigns(name), sequence_steps(step_order, channel, day_offset, template), sequence_enrollments(status)');
  return (
    <main style={S.main}>
      <h1 style={S.h1}>Outbound</h1>
      <div style={{ marginTop: -6 }}><OutboundNav /></div>
      {(seqs ?? []).map((s) => {
        const enr = (s.sequence_enrollments ?? []) as { status: string }[];
        return (
          <Card key={s.id} title={s.name} aside={<Link href={campaignPath(s.campaign_id, 'sequence')} style={{ fontSize: 13, fontWeight: 600 }}>{(s.campaigns as unknown as { name: string }).name}</Link>} sub={`${enr.filter((e) => e.status === 'active').length} active · ${enr.filter((e) => e.status === 'paused').length} paused · ${enr.filter((e) => e.status === 'stopped').length} stopped`}>
            <ol style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 14, lineHeight: '26px' }}>
              {((s.sequence_steps ?? []) as { step_order: number; channel: string; day_offset: number; template: string | null }[]).sort((a, b) => a.step_order - b.step_order).map((st) => (
                <li key={st.step_order}>Day {st.day_offset} · {st.channel === 'email' ? 'Email' : st.channel === 'linkedin_task' ? 'LinkedIn (manual)' : 'Call (manual)'} · {st.template}</li>
              ))}
            </ol>
          </Card>
        );
      })}
      {!seqs?.length && <p style={S.muted}>No sequences yet.</p>}
    </main>
  );
}
