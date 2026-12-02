'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition, type CSSProperties } from 'react';
import { addProspects, searchProspects, type ProspectFilters, type ProspectRow } from '@/lib/actions/prospects';

/** Prospect search (design/screens/Outbound-Prospect.dc.html): ICP filters, people results, enrich work email only. */
const chip = (bg: string, fg: string): CSSProperties => ({ fontSize: 12, fontWeight: 600, padding: '4px 8px', borderRadius: 5, background: bg, color: fg, display: 'inline-flex', gap: 4, alignItems: 'center' });
const pill = (bg: string, fg: string): CSSProperties => ({ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: bg, color: fg, whiteSpace: 'nowrap' });
const CRM_TONE: Record<ProspectRow['crm'], [string, string]> = { 'In CRM': ['var(--color-surface-muted)', 'var(--color-heading)'], New: ['var(--color-success-soft)', 'var(--color-success)'], Client: ['var(--color-danger-soft)', 'var(--color-danger)'], 'Partner lock': ['var(--color-warning-soft)', 'var(--color-warning)'], 'Do not contact': ['var(--color-danger-soft)', 'var(--color-danger)'], Excluded: ['var(--color-danger-soft)', 'var(--color-danger)'] };
const BLOCKED = new Set(['Client', 'Partner lock', 'Do not contact', 'Excluded']);
const th: CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textAlign: 'left', padding: '8px 10px', background: 'var(--color-surface-muted)' };
const td: CSSProperties = { fontSize: 13, padding: 10, borderTop: '1px solid var(--color-divider)' };
const card: CSSProperties = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8 };

function ChipList({ label, values, onChange, tone = ['var(--color-primary-soft)', 'var(--color-primary-strong)'] }: { label: string; values: string[]; onChange: (v: string[]) => void; tone?: [string, string] }) {
  const [draft, setDraft] = useState('');
  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-heading)', margin: '0 0 6px' }}>{label}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {values.map((v) => <span key={v} style={chip(tone[0], tone[1])}>{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} style={{ border: 0, background: 'none', color: tone[1], cursor: 'pointer', padding: 0 }}>×</button></span>)}
        <input aria-label={`Add ${label}`} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); onChange([...values, draft.trim()]); setDraft(''); } }} placeholder="+ add" style={{ border: 0, outline: 0, fontSize: 12, width: 60, background: 'none' }} />
      </div>
    </div>
  );
}

export function ProspectSearch({ campaigns, defaultCampaign, preset, apolloConfigured, budgetLeft }: { campaigns: { id: string; label: string; short: string }[]; defaultCampaign: string | null; preset: { name: string; filters: ProspectFilters }; apolloConfigured: boolean; budgetLeft: number | null }) {
  const [campaign, setCampaign] = useState(defaultCampaign ?? campaigns[0]?.id ?? '');
  const [f, setF] = useState<ProspectFilters>(preset.filters);
  const [rows, setRows] = useState<ProspectRow[]>([]);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<'apollo' | 'crm'>(apolloConfigured ? 'apollo' : 'crm');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const search = (filters = f) => start(async () => {
    const r = await searchProspects(filters);
    if (!r.ok) return setMsg(r.error);
    setRows(r.rows); setTotal(r.total); setSource(r.source); setSel(new Set());
  });
  useEffect(() => { search(preset.filters); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = rows.filter((r) => sel.has(r.key) && !BLOCKED.has(r.crm));
  const credits = chosen.filter((r) => r.source === 'apollo').length;
  const add = () => start(async () => {
    const r = await addProspects(campaign, chosen);
    if (!r.ok) return setMsg(r.error);
    setMsg(`Added ${r.added}.${r.skipped.length ? ` Skipped: ${r.skipped.join(', ')}` : ''}`);
    router.push(`/outbound/${campaign}?tab=research`);
  });
  const camp = campaigns.find((c) => c.id === campaign);

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <aside style={{ ...card, padding: 16, flex: '0 0 274px', display: 'flex', flexDirection: 'column', gap: 16, boxSizing: 'border-box' }} aria-label="Filters">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><h2 style={{ font: '600 17px Montserrat,Inter,sans-serif', color: 'var(--color-heading)', margin: 0 }}>Filters</h2><span style={pill('var(--color-primary-soft)', 'var(--color-primary-strong)')}>ICP: {preset.name}</span></div>
        <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-heading)' }}>Campaign
          <select className="input" value={campaign} onChange={(e) => setCampaign(e.target.value)} style={{ marginTop: 6, fontWeight: 400 }}>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
        </label>
        <ChipList label="Job titles" values={f.titles} onChange={(titles) => setF({ ...f, titles })} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-heading)', margin: '0 0 6px' }}>Employees</div>
          <select className="input" value={f.employees} onChange={(e) => setF({ ...f, employees: e.target.value })}><option value="1,50">1 to 50</option><option value="50,500">50 to 500</option><option value="50,1000">50 to 1,000</option><option value="500,5000">500 to 5,000</option></select>
        </div>
        <ChipList label="Location" values={f.locations} onChange={(locations) => setF({ ...f, locations })} />
        <ChipList label="Industry" values={f.industries} onChange={(industries) => setF({ ...f, industries })} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-heading)', margin: '0 0 6px' }}>Exclude</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{['IT services', 'Clients', 'Do not contact'].map((x) => <span key={x} style={chip('var(--color-danger-soft)', 'var(--color-danger)')}>{x}</span>)}</div>
        </div>
        <button type="button" onClick={() => search()} disabled={pending} style={{ minHeight: 36, borderRadius: 5, border: 0, background: 'var(--color-primary)', color: '#fff', font: '600 13px Inter,sans-serif', cursor: 'pointer' }}>{pending ? 'Searching…' : 'Search'}</button>
        <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: 0 }}>Revenue is checked later by research from public sources; Apollo revenue alone does not pass Gate 1.</p>
      </aside>

      <div style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{source === 'apollo' ? `${total.toLocaleString()} people in Apollo · showing ${rows.length}` : `Apollo is not connected (APOLLO_API_KEY): searching the CRM's ${rows.length} matching contacts instead`}</div>
        {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
            <thead><tr><th style={{ ...th, width: 40 }}><span className="visually-hidden">Select</span></th>{['Person', 'Company', 'Location', 'In our CRM?', 'Email'].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const blocked = BLOCKED.has(r.crm);
                const on = sel.has(r.key);
                return (
                  <tr key={r.key} style={{ background: on ? 'var(--color-row-selected)' : undefined }}>
                    <td style={td}><input type="checkbox" aria-label={`Select ${r.name}`} disabled={blocked} checked={on} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(r.key); else n.delete(r.key); return n; })} style={{ width: 18, height: 18 }} /></td>
                    <td style={td}><strong style={{ color: 'var(--color-heading)' }}>{r.name}</strong><div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{r.title}</div></td>
                    <td style={td}>{r.company}<div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{r.size ? `${r.size} people` : ''}</div></td>
                    <td style={td}>{r.location ?? '-'}</td>
                    <td style={td}><span style={pill(CRM_TONE[r.crm][0], CRM_TONE[r.crm][1])}>{r.crm}</span></td>
                    <td style={{ ...td, color: r.email.startsWith('hidden') ? 'var(--color-text-muted)' : 'var(--color-text)' }}>{r.email}</td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td style={td} colSpan={6}>{pending ? 'Searching…' : 'No matches. Adjust the filters.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ ...card, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 14 }}><strong style={{ color: 'var(--color-heading)' }}>{chosen.length} selected</strong> · {source === 'apollo' ? <>enrich work email only · estimated <strong style={{ color: 'var(--color-heading)' }}>{credits} credit{credits === 1 ? '' : 's'}</strong></> : 'already in the CRM · 0 credits'}{budgetLeft !== null ? ` · campaign budget left ${budgetLeft.toLocaleString()}` : ''}</div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, color: 'var(--color-text-muted)' }} title="Phones are never revealed by default (D13); it needs a webhook and is out of hackathon scope."><input type="checkbox" disabled style={{ width: 18, height: 18 }} /> Also reveal phone (up to 8 more credits each)</label>
            <button type="button" onClick={add} disabled={pending || !chosen.length || !campaign} style={{ minHeight: 36, padding: '0 14px', borderRadius: 5, border: 0, background: chosen.length ? 'var(--color-primary)' : 'var(--color-disabled)', color: '#fff', font: '600 13px Inter,sans-serif', cursor: chosen.length ? 'pointer' : 'not-allowed' }}>{source === 'apollo' ? 'Enrich and add' : 'Add'} to {camp?.short ?? 'campaign'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
