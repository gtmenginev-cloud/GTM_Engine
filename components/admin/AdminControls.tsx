'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { createMcpToken, resumeJobs, revokeMcpToken, setAutonomy, setBudget } from '@/lib/actions/admin';

function useRun() {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (p: () => Promise<{ ok: boolean; error?: string }>, okText: string) => start(async () => { const r = await p(); setMsg(r.ok ? okText : (r as { error: string }).error); if (r.ok) router.refresh(); });
  return { msg, pending, run };
}

export function ResumeJobs() {
  const { msg, pending, run } = useRun();
  return <><Button variant="primary" disabled={pending} onClick={() => run(() => resumeJobs(), 'Jobs resumed.')}>Resume background jobs</Button>{msg && <span className="muted-sm"> {msg}</span>}</>;
}

export function BudgetsEditor({ budgets }: { budgets: { id: string; label: string; limit: number }[] }) {
  const { msg, pending, run } = useRun();
  return (
    <div className="stack" style={{ gap: 6, marginTop: 10 }}>
      {budgets.map((b) => (
        <form key={b.id} className="row" action={(fd) => run(() => setBudget(b.id, Number(fd.get('limit'))), `${b.label} saved.`)}>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><span style={{ minWidth: 280 }}>{b.label}</span><input className="input" name="limit" type="number" min={0} step="any" defaultValue={b.limit} style={{ width: 120 }} /></label>
          <Button size="sm" type="submit" disabled={pending}>Save</Button>
        </form>
      ))}
      {msg && <div role="status" className="muted-sm">{msg}</div>}
    </div>
  );
}

export function AutonomyEditor({ rows, canEdit }: { rows: { id: string; action: string; level: string; approver_rule: string | null; daily_cap: number | null }[]; canEdit: boolean }) {
  const { msg, pending, run } = useRun();
  return (
    <>
      <table className="table" style={{ marginTop: 8 }}>
        <thead><tr><th scope="col">Action</th><th scope="col">Level</th><th scope="col">Approver</th><th scope="col">Daily limit</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{r.action}</td>
              <td>{canEdit ? <select className="input" aria-label={`Level for ${r.action}`} defaultValue={r.level} disabled={pending || r.action === 'outbound.email'} onChange={(e) => run(() => setAutonomy(r.id, e.target.value as 'L1', r.daily_cap), `${r.action} set to ${e.target.value}.`)}>{['L0', 'L1', 'L2', 'L3'].map((l) => <option key={l}>{l}</option>)}</select> : r.level}{r.action === 'outbound.email' && <div className="muted-sm">Fixed at L1: a human approves every external email</div>}</td>
              <td>{r.approver_rule?.replace(/_/g, ' ') ?? '-'}</td><td>{r.daily_cap ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {msg && <div role="status" className="muted-sm">{msg}</div>}
    </>
  );
}

export function ConnectorTokens({ tokens, appUrl }: { tokens: { id: string; name: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[]; appUrl: string }) {
  const { msg, pending, run } = useRun();
  const [token, setToken] = useState<string | null>(null);
  return (
    <div className="stack" style={{ gap: 10, marginTop: 10 }}>
      <div className="row">
        <Button variant="primary" disabled={pending} onClick={() => run(async () => { const r = await createMcpToken('Claude'); if (r.ok) setToken(r.token); return r; }, 'Token created. Copy it now; it is not shown again.')}>Create my connector token</Button>
      </div>
      {token && <div className="card" style={{ background: 'var(--color-surface-muted)' }}><div className="muted-sm">Connector URL (keep it secret):</div><code style={{ wordBreak: 'break-all' }}>{appUrl}/api/mcp/{token}</code></div>}
      <table className="table">
        <thead><tr><th scope="col">Name</th><th scope="col">Created</th><th scope="col">Last used</th><th scope="col">Status</th></tr></thead>
        <tbody>{tokens.map((t) => <tr key={t.id}><td>{t.name}</td><td>{new Date(t.created_at).toLocaleDateString()}</td><td>{t.last_used_at ? new Date(t.last_used_at).toLocaleString() : 'never'}</td><td>{t.revoked_at ? 'Revoked' : <Button size="sm" onClick={() => run(() => revokeMcpToken(t.id), 'Revoked.')}>Revoke</Button>}</td></tr>)}</tbody>
      </table>
      {msg && <div role="status" className="muted-sm">{msg}</div>}
    </div>
  );
}
