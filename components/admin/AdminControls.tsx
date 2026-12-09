'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type React from 'react';
import { Button } from '@/components/Button';
import { createMcpToken, resumeJobs, revokeMcpToken, runEvalsNow, setAutonomy, setBudget } from '@/lib/actions/admin';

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

const LEVEL: Record<string, [string, string]> = { L0: ['var(--color-surface-muted)', 'var(--color-text-secondary)'], L1: ['var(--color-primary-soft)', 'var(--color-primary-strong)'], L2: ['var(--color-warning-soft)', 'var(--color-warning)'], L3: ['var(--color-success-soft)', 'var(--color-success)'] };
const ACTION_LABEL: Record<string, string> = { 'outbound.email': 'Send outbound email', 'content.post': 'Publish an employee or CEO post', 'referral.ask': 'Send a referral ask', 'apollo.enrich': 'Enrich contacts in Apollo', 'crm.update_fields': 'Update CRM tags and fields', 'research.run': 'Research accounts', 'signals.scan': 'Scan signals', 'preread.build': 'Build pre-reads and briefs', 'pricing.terms': 'Pricing or commercial terms' };
const ORDER = ['outbound.email', 'content.post', 'referral.ask', 'apollo.enrich', 'crm.update_fields', 'research.run', 'signals.scan', 'preread.build', 'pricing.terms'];

/** Autonomy by action (design/screens/Admin-Integrations.dc.html). Outbound email is fixed at L1. */
export function AutonomyEditor({ rows, canEdit }: { rows: { id: string; action: string; level: string; approver_rule: string | null; daily_cap: number | null }[]; canEdit: boolean }) {
  const { msg, pending, run } = useRun();
  const th: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textAlign: 'left', padding: '8px 10px', background: 'var(--color-surface-muted)' };
  const td: React.CSSProperties = { fontSize: 13, padding: 10, borderTop: '1px solid var(--color-divider)' };
  const sorted = [...rows].sort((a, b) => ORDER.indexOf(a.action) - ORDER.indexOf(b.action));
  return (
    <>
      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
        <thead><tr>{['Action', 'Level', 'Approver', 'Daily limit'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={r.id}>
              <td style={td}>{ACTION_LABEL[r.action] ?? r.action}</td>
              <td style={td}>{canEdit && r.action !== 'outbound.email'
                ? <select aria-label={`Level for ${r.action}`} defaultValue={r.level} disabled={pending} onChange={(e) => run(() => setAutonomy(r.id, e.target.value as 'L1', r.daily_cap), `${ACTION_LABEL[r.action] ?? r.action} set to ${e.target.value}.`)} style={{ fontSize: 12, fontWeight: 600, padding: '2px 6px', borderRadius: 999, border: 0, background: LEVEL[r.level][0], color: LEVEL[r.level][1], cursor: 'pointer' }}>{['L0', 'L1', 'L2', 'L3'].map((l) => <option key={l}>{l}</option>)}</select>
                : <span title={r.action === 'outbound.email' ? 'Fixed at L1: a human approves every external email' : undefined} style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: LEVEL[r.level][0], color: LEVEL[r.level][1] }}>{r.level}</span>}</td>
              <td style={td}>{r.approver_rule === 'named_sender_or_delegate' ? 'Named sender or recorded delegate' : r.approver_rule === 'named_author' ? 'The author' : r.approver_rule === 'named_referrer_owner' ? 'Campaign owner' : r.approver_rule === 'manager' ? 'Never drafted for sending' : r.level === 'L2' ? 'Notify record owner' : '-'}</td>
              <td style={td}>{r.daily_cap ? `${r.daily_cap}${r.action === 'outbound.email' ? ' per mailbox' : ''}` : r.action === 'apollo.enrich' ? 'Campaign budget' : '-'}</td>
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

export function RunEvalsButton() {
  const { msg, pending, run } = useRun();
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      {msg && <span className="muted-sm">{msg}</span>}
      <Button disabled={pending} onClick={() => run(async () => { const r = await runEvalsNow(); return r.ok ? { ok: true } : r; }, 'Evals run.')}>{pending ? 'Running…' : 'Run evals'}</Button>
    </span>
  );
}
