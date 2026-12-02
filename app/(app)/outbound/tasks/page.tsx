import Link from 'next/link';
import { S } from '@/components/design';
import { OutboundNav } from '@/components/outbound/OutboundNav';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { loadManualTasks } from '@/lib/outbound/tasks';
import { accountPath } from '@/lib/routes';

export const metadata = { title: 'Outbound tasks · GTM Engine' };

/** Manual sequence steps (LinkedIn and calls are never automated, D6): what is due, with copy-and-open. */
export default async function TasksPage() {
  await requireUser();
  const db = await createClient();
  // Shared with Ask's list_manual_tasks tool. As before, a read error shows an empty list on this page.
  const tasks = await loadManualTasks(db).catch(() => []);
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
                <td style={S.td}>{t.due <= new Date() ? <strong style={{ color: 'var(--color-warning)' }}>Due</strong> : t.due.toLocaleDateString()}</td>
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
