import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { AutonomyEditor } from '@/components/admin/AdminControls';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { GUARD_LABEL } from '@/lib/guards/types';

export const metadata = { title: 'Guardrails and evals · GTM Engine' };

export default async function GuardrailsPage() {
  const user = await requireUser();
  const db = await createClient();
  const [{ data: autonomy }, { data: runs }, { data: cases }] = await Promise.all([
    db.from('autonomy_settings').select('id, action, level, approver_rule, daily_cap').order('level'),
    db.from('eval_runs').select('run_id, eval_case_id, passed, detail, at').order('at', { ascending: false }).limit(60),
    db.from('eval_cases').select('id, number, name').order('number'),
  ]);
  const last = runs?.[0]?.run_id;
  const lastRun = (runs ?? []).filter((r) => r.run_id === last);
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Guardrails and evals" subtitle="L0 suggest · L1 draft and approve · L2 act and notify · L3 fully automatic. Guards run at draft time and again before every send." />
      <SectionCard title="Autonomy by action"><AutonomyEditor rows={autonomy ?? []} canEdit={can.seeCosts(user.roles)} /></SectionCard>
      <SectionCard title="Guards" subtitle="Deterministic first, then the AI judge (advisory unless the score is very low).">
        <ul style={{ paddingLeft: 18, fontSize: 13, lineHeight: '22px', columns: 2 }}>{Object.values(GUARD_LABEL).map((g) => <li key={g}>{g}</li>)}</ul>
      </SectionCard>
      <SectionCard title="Golden evals" subtitle={last ? `Last run ${new Date(lastRun[0].at).toLocaleString()}: ${lastRun.filter((r) => r.passed).length} of ${lastRun.length} run cases pass. Run with npm run evals.` : 'Not run yet. Run with npm run evals.'}>
        <table className="table" style={{ marginTop: 8 }}>
          <thead><tr><th scope="col">#</th><th scope="col">Case</th><th scope="col">Result</th><th scope="col">Detail</th></tr></thead>
          <tbody>{(cases ?? []).map((c) => { const r = lastRun.find((x) => x.eval_case_id === c.id); return <tr key={c.id}><td>{c.number}</td><td>{c.name}</td><td>{r ? <StatusBadge status={r.passed ? 'pass' : 'fail'} /> : <StatusBadge status="pending" label="Skipped" />}</td><td className="muted-sm">{String((r?.detail as { detail?: string })?.detail ?? 'Needs GEMINI_API_KEY')}</td></tr>; })}</tbody>
        </table>
      </SectionCard>
    </main>
  );
}
