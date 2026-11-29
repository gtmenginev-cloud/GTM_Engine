'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { Drawer } from '@/components/Drawer';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { addProofItem, updateProofItem } from '@/lib/actions/brain';

type P = { id: string; code: string; result_text: string; metric: string | null; anon_descriptor: string; client_name: string | null; naming: string; source_url: string | null; expires_at: string | null; status: string; usedIn: number; offerName: string };

export function ProofVault({ proofs, offers, canEdit }: { proofs: P[]; offers: { id: string; code: string; name: string; family: string; buyer_trigger: string | null }[]; canEdit: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (p: Promise<{ ok: true } | { ok: false; error: string }>, okText: string) => start(async () => { const r = await p; setMsg(r.ok ? okText : r.error); if (r.ok) { setAdding(false); router.refresh(); } });
  const problems = proofs.filter((p) => p.status === 'stale' || p.status === 'conflicted');
  return (
    <>
      {problems.map((p) => (
        <div key={p.id} role="alert" className="card" style={{ background: p.status === 'conflicted' ? 'var(--color-danger-soft)' : 'var(--color-warning-soft)' }}>
          <strong className="strong">{p.code} is {p.status}</strong> · {p.result_text} · cited in {p.usedIn} draft version{p.usedIn === 1 ? '' : 's'}.
          {canEdit && <span className="row" style={{ marginTop: 8 }}><Button size="sm" variant="primary" disabled={pending} onClick={() => run(updateProofItem(p.id, { status: 'active', expiresAt: new Date(Date.now() + 180 * 864e5).toISOString() }), `${p.code} re-verified for 180 days. Drafts citing it are being re-checked.`)}>Re-verify (180 days)</Button><Button size="sm" onClick={() => run(updateProofItem(p.id, { status: 'retired' }), `${p.code} retired.`)}>Retire</Button></span>}
        </div>
      ))}
      {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
      <SectionCard title={`Proof vault · ${proofs.length}`} aside={canEdit ? <Button variant="primary" onClick={() => setAdding(true)}>Add proof item</Button> : null}>
        <div className="table-wrap">
          <table className="table" style={{ marginTop: 8 }}>
            <thead><tr><th scope="col">ID</th><th scope="col">Result</th><th scope="col">Offering</th><th scope="col">Client and naming</th><th scope="col">Source</th><th scope="col">Expires</th><th scope="col">Status</th><th scope="col">Used in</th></tr></thead>
            <tbody>
              {proofs.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>{p.code}</td><td>{p.result_text}</td><td>{p.offerName}</td>
                  <td>{p.naming === 'named' ? p.client_name : p.anon_descriptor}<div className="muted-sm">{p.naming.replace('_', ' ')}</div></td>
                  <td>{p.source_url ? <a href={p.source_url} target="_blank" rel="noopener noreferrer">source</a> : 'none'}</td>
                  <td>{p.expires_at ? new Date(p.expires_at).toLocaleDateString() : '-'}</td>
                  <td>{canEdit ? <select className="input" aria-label={`Status of ${p.code}`} value={p.status} onChange={(e) => run(updateProofItem(p.id, { status: e.target.value as 'active' }), `${p.code} set to ${e.target.value}. Citing drafts re-checked.`)}>{['active', 'stale', 'conflicted', 'retired'].map((s) => <option key={s}>{s}</option>)}</select> : <StatusBadge status={p.status} />}</td>
                  <td>{p.usedIn}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
      <SectionCard title={`Offerings · ${offers.length}`} subtitle="Names are proposals pending the marketing manager's confirmation; codes are internal.">
        <ul style={{ paddingLeft: 18, fontSize: 14, lineHeight: '24px' }}>{offers.map((o) => <li key={o.id}><strong className="strong">{o.name}</strong> · {o.family} · “{o.buyer_trigger}”</li>)}</ul>
      </SectionCard>
      {adding && (
        <Drawer title="Add proof item" onClose={() => setAdding(false)}>
          <form className="stack" style={{ gap: 8 }} action={(fd) => run(addProofItem({ code: String(fd.get('code')), offerId: String(fd.get('offer')), resultText: String(fd.get('result')), metric: (fd.get('metric') as string) || null, baseline: (fd.get('baseline') as string) || null, anonDescriptor: String(fd.get('anon')), naming: fd.get('naming') as 'anonymized', clientName: (fd.get('client') as string) || null, sourceUrl: String(fd.get('source')), expiresAt: fd.get('expires') ? new Date(String(fd.get('expires'))).toISOString() : null }), 'Proof item added.')}>
            <label className="field">Code<input className="input" name="code" placeholder="PV-A4-05" required /></label>
            <label className="field">Offering<select className="input" name="offer">{offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
            <label className="field">Result (the claim, with its number)<textarea className="input" name="result" rows={2} required /></label>
            <label className="field">Metric<input className="input" name="metric" placeholder="38%" /></label>
            <label className="field">Baseline<input className="input" name="baseline" /></label>
            <label className="field">Anonymized descriptor<input className="input" name="anon" placeholder="a global workforce company" required /></label>
            <label className="field">Naming<select className="input" name="naming" defaultValue="anonymized"><option value="anonymized">anonymized</option><option value="named">named (client approved in writing)</option><option value="internal_only">internal only</option></select></label>
            <label className="field">Client name (only if named; never committed to this public repo's seed)<input className="input" name="client" /></label>
            <label className="field">Source URL<input className="input" name="source" type="url" required /></label>
            <label className="field">Expires<input className="input" name="expires" type="date" /></label>
            <Button type="submit" variant="primary" disabled={pending}>Add</Button>
          </form>
        </Drawer>
      )}
    </>
  );
}
