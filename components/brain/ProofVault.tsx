'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type React from 'react';
import { Button } from '@/components/Button';
import { Drawer } from '@/components/Drawer';
import { addProofItem, updateProofItem } from '@/lib/actions/brain';

type P = { id: string; code: string; result_text: string; metric: string | null; baseline: string | null; anon_descriptor: string; client_name: string | null; naming: string; source_url: string | null; expires_at: string | null; status: string; used: { drafts: number; blocked: number }; offerName: string };
const ST: Record<string, [string, string]> = { active: ['var(--color-success-soft)', 'var(--color-success)'], stale: ['var(--color-warning-soft)', 'var(--color-warning)'], conflicted: ['var(--color-danger-soft)', 'var(--color-danger)'], retired: ['var(--color-surface-muted)', 'var(--color-text-secondary)'], draft: ['var(--color-primary-soft)', 'var(--color-primary-strong)'] };
const th: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textAlign: 'left', padding: '8px 10px', background: 'var(--color-surface-muted)' };
const td: React.CSSProperties = { fontSize: 13, padding: 10, borderTop: '1px solid var(--color-divider)', verticalAlign: 'top' };

function useRun() {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (p: Promise<{ ok: true } | { ok: false; error: string }>, okText: string, after?: () => void) => start(async () => { const r = await p; setMsg(r.ok ? okText : r.error); if (r.ok) { after?.(); router.refresh(); } });
  return { msg, pending, run };
}

/** Proof vault (design/screens/Brain.dc.html). Changing an item sends every draft citing it back through the guards. */
export function ProofVault({ proofs, canEdit }: { proofs: P[]; canEdit: boolean }) {
  const { msg, pending, run } = useRun();
  const problems = proofs.filter((p) => p.status === 'stale' || p.status === 'conflicted');
  const expires = (p: P) => !p.expires_at ? '-' : new Date(p.expires_at) < new Date() ? `Expired ${new Date(p.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : new Date(p.expires_at).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
  return (
    <>
      {problems.map((p) => (
        <section key={p.id} role="alert" style={{ background: 'var(--color-warning-soft)', border: '1px solid var(--color-warning-border)', borderRadius: 8, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <h2 style={{ font: '600 17px Montserrat,Inter,sans-serif', color: 'var(--color-heading)', margin: 0 }}>{p.status === 'conflicted' ? 'Conflict' : 'Stale'}: {p.code} · {p.result_text}</h2>
            <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: 'var(--color-warning-soft)', color: 'var(--color-warning)' }}>Blocks {p.used.blocked} draft{p.used.blocked === 1 ? '' : 's'}</span>
          </div>
          <p style={{ fontSize: 14, margin: '8px 0 12px' }}>{p.status === 'conflicted' ? 'Two values are in circulation. Confirm the right value against its source and state the baseline; the other is retired.' : 'The verification window has passed. Re-verify against the source or retire it.'} Drafts citing it stay blocked until then.</p>
          {canEdit && (
            <form style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }} action={(fd) => run(updateProofItem(p.id, { status: 'active', resultText: String(fd.get('result') || p.result_text), expiresAt: new Date(Date.now() + 180 * 864e5).toISOString() }), `${p.code} re-verified for 180 days. Drafts citing it are being re-checked.`)}>
              <label className="field" style={{ flex: 1, minWidth: 260 }}>Confirmed result (with its baseline)<input className="input" name="result" defaultValue={p.result_text} /></label>
              <button type="submit" disabled={pending} style={{ minHeight: 36, padding: '0 14px', borderRadius: 5, border: 0, background: 'var(--color-primary)', color: '#fff', font: '600 13px Inter,sans-serif', cursor: 'pointer' }}>Resolve and unblock drafts</button>
              <button type="button" disabled={pending} onClick={() => run(updateProofItem(p.id, { status: 'retired' }), `${p.code} retired.`)} style={{ minHeight: 36, padding: '0 14px', borderRadius: 5, border: 0, background: 'var(--color-surface-strong)', color: 'var(--color-heading)', font: '600 13px Inter,sans-serif', cursor: 'pointer' }}>Retire</button>
            </form>
          )}
        </section>
      ))}
      {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
      <div className="card" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 960 }}>
          <thead><tr>{['ID', 'Result', 'Offering', 'Client and naming', 'Source', 'Expires', 'Status', 'Used in'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {proofs.map((p) => (
              <tr key={p.id}>
                <td style={{ ...td, fontWeight: 700, color: 'var(--color-heading)', whiteSpace: 'nowrap' }}>{p.code}</td>
                <td style={td}>{p.result_text}</td>
                <td style={td}><span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: 'var(--color-primary-soft)', color: 'var(--color-primary-strong)' }}>{p.offerName}</span></td>
                <td style={td}>{p.naming === 'named' ? p.client_name : p.anon_descriptor.charAt(0).toUpperCase() + p.anon_descriptor.slice(1)}<div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{p.naming === 'named' ? 'Named with approval' : p.naming === 'internal_only' ? 'Internal only: cannot be cited' : `Anonymized: ${p.anon_descriptor}`}</div></td>
                <td style={td}>{p.source_url ? <a href={p.source_url} target="_blank" rel="noopener noreferrer">Source</a> : 'None attached'}</td>
                <td style={td}>{expires(p)}</td>
                <td style={td}>{canEdit
                  ? <select aria-label={`Status of ${p.code}`} value={p.status} onChange={(e) => run(updateProofItem(p.id, { status: e.target.value as 'active' }), `${p.code} set to ${e.target.value}. Citing drafts re-checked.`)} style={{ fontSize: 12, fontWeight: 600, padding: '2px 6px', borderRadius: 999, border: 0, background: ST[p.status][0], color: ST[p.status][1], cursor: 'pointer' }}>{['active', 'stale', 'conflicted', 'retired'].map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}</select>
                  : <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: ST[p.status][0], color: ST[p.status][1] }}>{p.status.charAt(0).toUpperCase() + p.status.slice(1)}</span>}</td>
                <td style={td}>{p.naming === 'internal_only' ? 'Cannot be cited' : p.status !== 'active' && p.used.blocked ? `Blocked: ${p.used.blocked} draft${p.used.blocked === 1 ? '' : 's'}` : p.used.drafts ? `${p.used.drafts} email${p.used.drafts === 1 ? '' : 's'}` : 'Not used yet'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function AddProofButton({ offers }: { offers: { id: string; name: string }[] }) {
  const [adding, setAdding] = useState(false);
  const { msg, pending, run } = useRun();
  return (
    <>
      <Button variant="primary" onClick={() => setAdding(true)}>Add proof item</Button>
      {adding && (
        <Drawer title="Add proof item" onClose={() => setAdding(false)}>
          <form className="stack" style={{ gap: 8 }} action={(fd) => run(addProofItem({ code: String(fd.get('code')), offerId: String(fd.get('offer')), resultText: String(fd.get('result')), metric: (fd.get('metric') as string) || null, baseline: (fd.get('baseline') as string) || null, anonDescriptor: String(fd.get('anon')), naming: fd.get('naming') as 'anonymized', clientName: (fd.get('client') as string) || null, sourceUrl: String(fd.get('source')), expiresAt: fd.get('expires') ? new Date(String(fd.get('expires'))).toISOString() : null }), 'Proof item added.', () => setAdding(false))}>
            <label className="field">Code<input className="input" name="code" placeholder="PV-A4-07" required /></label>
            <label className="field">Offering<select className="input" name="offer">{offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
            <label className="field">Result (the claim, with its number)<textarea className="input" name="result" rows={2} required /></label>
            <label className="field">Metric<input className="input" name="metric" placeholder="38%" /></label>
            <label className="field">Baseline<input className="input" name="baseline" /></label>
            <label className="field">Anonymized descriptor<input className="input" name="anon" placeholder="a global workforce company" required /></label>
            <label className="field">Naming<select className="input" name="naming" defaultValue="anonymized"><option value="anonymized">anonymized</option><option value="named">named (client approved in writing)</option><option value="internal_only">internal only</option></select></label>
            <label className="field">Client name (only if named)<input className="input" name="client" /></label>
            <label className="field">Source URL<input className="input" name="source" type="url" required /></label>
            <label className="field">Expires<input className="input" name="expires" type="date" /></label>
            {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
            <Button type="submit" variant="primary" disabled={pending}>Add</Button>
          </form>
        </Drawer>
      )}
    </>
  );
}
