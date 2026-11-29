'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { SectionCard } from '@/components/SectionCard';
import { addApolloCompanies, addCrmAccounts, searchApolloCompanies, type ProspectCompany } from '@/lib/actions/outbound';

type Crm = { id: string; name: string; domain: string; industry: string | null; employees: number | null; locked: boolean };
const RANGES = ['1,10', '11,50', '51,200', '201,500', '501,1000', '1001,5000'];

export function ProspectSearch({ campaigns, defaultCampaign, crm, crmQuery, apolloConfigured }: { campaigns: { id: string; label: string }[]; defaultCampaign: string | null; crm: Crm[]; crmQuery: string; apolloConfigured: boolean }) {
  const [campaign, setCampaign] = useState(defaultCampaign ?? campaigns[0]?.id ?? '');
  const [results, setResults] = useState<ProspectCompany[] | null>(null);
  const [total, setTotal] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [crmSel, setCrmSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const search = (fd: FormData) =>
    start(async () => {
      setMsg(null);
      const r = await searchApolloCompanies({ name: String(fd.get('name') || ''), locations: String(fd.get('loc') || '').split(',').map((s) => s.trim()).filter(Boolean), employeeRanges: fd.getAll('size').map(String) });
      if (!r.ok) return setMsg(r.error);
      setResults(r.companies);
      setTotal(r.total);
      setSel(new Set());
    });
  const chosen = (results ?? []).filter((c) => sel.has(c.apolloId) && c.domain && !c.blocked);
  const newOnes = chosen.filter((c) => !c.inCrm).length;
  const add = () =>
    start(async () => {
      const r = await addApolloCompanies(campaign, chosen.map((c) => ({ apolloId: c.apolloId, name: c.name, domain: c.domain! })));
      if (!r.ok) return setMsg(r.error);
      setMsg(`Added ${r.added}.${r.skipped.length ? ` Skipped: ${r.skipped.map((s) => `${s.name} (${s.reason})`).join(', ')}` : ''}`);
      router.push(`/outbound/${campaign}?tab=research`);
    });
  const addCrm = () =>
    start(async () => {
      const r = await addCrmAccounts(campaign, [...crmSel]);
      if (!r.ok) return setMsg(r.error);
      router.push(`/outbound/${campaign}?tab=research`);
    });

  return (
    <>
      <label className="field" style={{ maxWidth: 520 }}>Add to campaign
        <select className="input" value={campaign} onChange={(e) => setCampaign(e.target.value)}>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}

      <SectionCard title="Apollo company search" subtitle="Company search costs 1 Apollo credit per page of 25. Adding a new company enriches it once (1 credit) for headcount, industry and technologies. Emails are enriched later, only for contacts at accounts that pass research.">
        {!apolloConfigured && <div role="alert" className="tag tag--danger" style={{ marginTop: 8 }}>APOLLO_API_KEY is not set on the server.</div>}
        <form action={search} className="stack" style={{ gap: 10, marginTop: 12 }}>
          <div className="row">
            <label className="field" style={{ flex: 1 }}>Company name contains<input className="input" name="name" placeholder="e.g. lending" /></label>
            <label className="field" style={{ flex: 1 }}>Locations (comma separated)<input className="input" name="loc" defaultValue="United States" /></label>
          </div>
          <fieldset className="row" style={{ border: 0, padding: 0 }}>
            <legend className="field">Employees</legend>
            {RANGES.map((r) => <label key={r} className="row" style={{ fontSize: 13 }}><input type="checkbox" name="size" value={r} defaultChecked={r === '51,200' || r === '201,500'} /> {r.replace(',', ' to ')}</label>)}
          </fieldset>
          <p className="muted-sm" style={{ margin: 0 }}>Revenue is checked later by research from public sources; Apollo revenue alone does not pass Gate 1. Clients, partner-locked and do-not-contact companies are blocked.</p>
          <div><Button type="submit" variant="primary" disabled={pending || !apolloConfigured}>{pending ? 'Searching…' : 'Search (1 credit)'}</Button></div>
        </form>
        {results && (
          <>
            <p className="muted-sm">{total.toLocaleString()} companies match · showing {results.length}</p>
            <table className="table">
              <thead><tr><th scope="col">Select</th><th scope="col">Company</th><th scope="col">Domain</th><th scope="col">In CRM?</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {results.map((c) => (
                  <tr key={c.apolloId}>
                    <td><input type="checkbox" aria-label={`Select ${c.name}`} disabled={Boolean(c.blocked) || !c.domain} checked={sel.has(c.apolloId)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(c.apolloId); else n.delete(c.apolloId); return n; })} /></td>
                    <td>{c.name}</td><td>{c.domain ?? 'no domain'}</td><td>{c.inCrm ? 'Yes' : 'No'}</td>
                    <td>{c.blocked ? <span className="tag tag--danger">Blocked: {c.blocked}</span> : <span className="tag tag--success">Eligible</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="row" style={{ marginTop: 10 }}>
              <span>{chosen.length} selected · {newOnes} new · estimated {newOnes} Apollo credit{newOnes === 1 ? '' : 's'} (enrichment)</span>
              <Button variant="primary" onClick={add} disabled={pending || !chosen.length || !campaign}>Enrich and add</Button>
            </div>
          </>
        )}
      </SectionCard>

      <SectionCard title="From the CRM" subtitle="Target accounts already in the CRM. 0 credits.">
        <form method="get" className="row" style={{ marginTop: 10 }}>
          {defaultCampaign && <input type="hidden" name="campaign" value={defaultCampaign} />}
          <input className="input" name="q" defaultValue={crmQuery} placeholder="Search by name" style={{ maxWidth: 320 }} />
          <Button type="submit">Search CRM</Button>
        </form>
        <table className="table" style={{ marginTop: 10 }}>
          <thead><tr><th scope="col">Select</th><th scope="col">Account</th><th scope="col">Industry</th><th scope="col">Employees</th></tr></thead>
          <tbody>
            {crm.map((a) => (
              <tr key={a.id}>
                <td><input type="checkbox" aria-label={`Select ${a.name}`} disabled={a.locked} checked={crmSel.has(a.id)} onChange={(e) => setCrmSel((s) => { const n = new Set(s); if (e.target.checked) n.add(a.id); else n.delete(a.id); return n; })} /></td>
                <td>{a.name} <span className="muted-sm">{a.domain}</span>{a.locked && <span className="tag tag--danger" style={{ marginLeft: 6 }}>Locked</span>}</td><td>{a.industry}</td><td>{a.employees}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="row" style={{ marginTop: 10 }}><Button variant="primary" onClick={addCrm} disabled={pending || !crmSel.size || !campaign}>Add {crmSel.size} to campaign</Button></div>
      </SectionCard>
    </>
  );
}
