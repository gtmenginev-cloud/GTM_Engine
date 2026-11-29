import Link from 'next/link';
import { S } from '@/components/design';
import { OutboundNav } from '@/components/outbound/OutboundNav';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath } from '@/lib/routes';

export const metadata = { title: 'Outbound tasks · GTM Engine' };

/** Manual sequence steps (LinkedIn and calls are never automated, D6): what is due, with copy-and-open. */
export default async function TasksPage() {
  await requireUser();
  const db = await createClient();
  const { data: enr } = await db.from('sequence_enrollments').select('id, current_step, created_at, people(full_name, title, account_id, accounts(name)), sequences(name, sequence_steps(step_order, channel, day_offset, template))').eq('status', 'active').limit(300);
  const tasks = (enr ?? []).flatMap((e) => {
    const steps = ((e.sequences as unknown as { sequence_steps: { step_order: number; channel: string; day_offset: number; template: string | null }[] } | null)?.sequence_steps ?? []).sort((a, b) => a.step_order - b.step_order);
    const next = steps.find((s) => s.step_order === e.current_step + 1);
    if (!next || next.channel === 'email') return [];
    const due = new Date(new Date(e.created_at).getTime() + next.day_offset * 864e5);
    const p = e.people as unknown as { full_name: string; title: string | null; account_id: string; accounts: { name: string } | null };
    return [{ id: e.id, due, channel: next.channel === 'linkedin_task' ? 'LinkedIn' : 'Call', step: next.step_order, what: next.template ?? '', p }];
  }).sort((a, b) => a.due.getTime() - b.due.getTime());
  return (
    <main style={S.main}>
      <h1 style={S.h1}>Outbound</h1>
      <div style={{ marginTop: -6 }}><OutboundNav /></div>
      <div className="card" style={{ ...S.card, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Due', 'Task', 'Person', 'Account', ''].map((h) => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
          <tbody>
            {tasks.map((t) => (
              <tr key={t.id}>
                <td style={S.td}>{t.due <= new Date() ? <strong style={{ color: '#945b00' }}>Due</strong> : t.due.toLocaleDateString()}</td>
                <td style={S.td}>{t.channel} · step {t.step} · {t.what}</td>
                <td style={S.td}>{t.p.full_name}<div style={{ ...S.muted, fontSize: 12 }}>{t.p.title}</div></td>
                <td style={S.td}><Link href={accountPath(t.p.account_id)}>{t.p.accounts?.name}</Link></td>
                <td style={S.td}>{t.channel === 'LinkedIn' && <a href={`https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${t.p.full_name} ${t.p.accounts?.name ?? ''}`)}`} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600 }}>Open LinkedIn</a>}</td>
              </tr>
            ))}
            {!tasks.length && <tr><td style={S.td} colSpan={5}>No manual tasks.</td></tr>}
          </tbody>
        </table>
      </div>
      <p style={{ ...S.muted, margin: 0 }}>LinkedIn steps are manual: copy the note, open LinkedIn, do it yourself. Nothing is automated on LinkedIn.</p>
    </main>
  );
}
