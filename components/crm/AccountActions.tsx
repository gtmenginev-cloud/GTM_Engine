'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type React from 'react';
import { Button } from '@/components/Button';
import { Drawer } from '@/components/Drawer';
import { createDeal, logActivity, updateDeal } from '@/lib/actions/crm';

export function AccountActions({ accountId }: { accountId: string }) {
  const [open, setOpen] = useState<'note' | 'meeting' | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Button onClick={() => setOpen('note')}>Log note</Button>
      <Button onClick={() => setOpen('meeting')}>Log meeting</Button>
      {open && (
        <Drawer title={open === 'note' ? 'Log note' : 'Log meeting'} onClose={() => setOpen(null)}>
          <textarea className="input" rows={5} aria-label="Text" value={text} onChange={(e) => setText(e.target.value)} />
          {open === 'meeting' && <p className="muted-sm" style={{ margin: 0 }}>A meeting on an account a campaign contacted counts toward the KPI funnel.</p>}
          {err && <div role="alert" className="tag tag--danger">{err}</div>}
          <Button variant="primary" disabled={pending} onClick={() => start(async () => { const r = await logActivity(accountId, open, text); if (!r.ok) setErr(r.error); else { setOpen(null); setText(''); router.refresh(); } })}>Save</Button>
        </Drawer>
      )}
    </>
  );
}

type Deal = { id: string; name: string; stage: string; value_usd: number | null; source: string | null; bantt: Record<string, string>; next_step: string | null; health: string | null; offerName: string | null };
const STAGES = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation', 'Won', 'Lost'] as const;
const B = [['budget', 'Budget'], ['authority', 'Authority'], ['need', 'Need'], ['timeline', 'Timeline'], ['technical', 'Technical fit']] as const;

const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderTop: '1px solid var(--color-divider)', fontSize: 13 };
const card: React.CSSProperties = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: 16 };
const h2: React.CSSProperties = { font: '600 16px Montserrat,Inter,sans-serif', color: 'var(--color-heading)', margin: '0 0 6px' };

/** Deal and BANTT cards (design/screens/CRM-Account.dc.html). BANTT is required to leave Discovery. */
export function DealPanel({ accountId, deals, offers, canEdit, campaignId }: { accountId: string; deals: Deal[]; offers: { id: string; name: string }[]; canEdit: boolean; campaignId: string | null }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (p: Promise<{ ok: true } | { ok: false; error: string }>) => start(async () => { const r = await p; setMsg(r.ok ? 'Saved.' : r.error); if (r.ok) { setEditing(null); setAdding(false); router.refresh(); } });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {deals.map((d) => (
        <div key={d.id} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section style={card}>
            <h2 style={h2}>Deal · {d.name}</h2>
            <div style={row}><span>Stage</span>{canEdit ? <select aria-label="Stage" defaultValue={d.stage} onChange={(e) => run(updateDeal(d.id, { stage: e.target.value as (typeof STAGES)[number] }))} style={{ font: '600 13px Inter,sans-serif', color: 'var(--color-heading)', border: 0, background: 'none', textAlign: 'right', cursor: 'pointer' }}>{STAGES.map((s) => <option key={s} value={s}>{s === 'Qualified meeting' ? 'Qualified meeting (SQL)' : s}</option>)}</select> : <strong style={{ color: 'var(--color-heading)' }}>{d.stage}</strong>}</div>
            <div style={row}><span>Value</span><strong style={{ color: 'var(--color-heading)' }}>{d.value_usd ? `$${Math.round(d.value_usd / 1000)}k est.` : '-'}</strong></div>
            <div style={row}><span>Source</span><strong style={{ color: 'var(--color-heading)' }}>{d.source ? d.source.charAt(0).toUpperCase() + d.source.slice(1) : '-'}</strong></div>
            <div style={row}><span>Offer</span><strong style={{ color: 'var(--color-heading)' }}>{d.offerName ?? '-'}</strong></div>
            <div style={row}><span>Health</span><strong style={{ color: d.health === 'good' ? 'var(--color-success)' : 'var(--color-warning)' }}>{d.health === 'good' ? 'Active' : d.health?.replace('_', ' ') ?? '-'}</strong></div>
          </section>
          <section style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><h2 style={h2}>BANTT</h2>{canEdit && editing !== d.id && <button type="button" onClick={() => setEditing(d.id)} style={{ border: 0, background: 'none', color: 'var(--color-primary)', font: '600 13px Inter,sans-serif', cursor: 'pointer' }}>Edit</button>}</div>
            {editing === d.id ? (
              <form style={{ display: 'flex', flexDirection: 'column', gap: 6 }} action={(fd) => run(updateDeal(d.id, { bantt: Object.fromEntries(B.map(([k]) => [k, String(fd.get(k) ?? '')])), nextStep: String(fd.get('next') ?? '') }))}>
                {B.map(([k, l]) => <label key={k} className="field">{l}<input className="input" name={k} defaultValue={d.bantt?.[k] ?? ''} /></label>)}
                <label className="field">Next step<input className="input" name="next" defaultValue={d.next_step ?? ''} /></label>
                <div style={{ display: 'flex', gap: 8 }}><Button type="submit" variant="primary" disabled={pending}>Save</Button><Button onClick={() => setEditing(null)}>Cancel</Button></div>
              </form>
            ) : (
              <>
                {B.map(([k, l]) => <div key={k} style={row}><span>{l}</span><span style={{ color: d.bantt?.[k] && !/not yet/i.test(d.bantt[k]) ? 'var(--color-heading)' : 'var(--color-warning)', fontWeight: d.bantt?.[k] && !/not yet/i.test(d.bantt[k]) ? 400 : 600, textAlign: 'right' }}>{d.bantt?.[k] || 'Not yet known'}</span></div>)}
                <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '8px 0 0' }}>Filled from emails and call notes; edit any field. Required to leave Discovery.</p>
              </>
            )}
          </section>
        </div>
      ))}
      {canEdit && !adding && <Button onClick={() => setAdding(true)}>New deal</Button>}
      {canEdit && adding && (
        <section style={card}>
          <h2 style={h2}>New deal</h2>
          <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 8px' }}>Creates a qualified meeting (SQL). On a contacted account it counts as a qualified outcome.</p>
          <form style={{ display: 'flex', flexDirection: 'column', gap: 6 }} action={(fd) => run(createDeal({ accountId, name: String(fd.get('name')), offerId: (fd.get('offer') as string) || null, valueUsd: fd.get('value') ? Number(fd.get('value')) : null, source: String(fd.get('source')), campaignId }))}>
            <label className="field">Name<input className="input" name="name" required placeholder="Sprint Zero, low-code exit" /></label>
            <label className="field">Offer<select className="input" name="offer">{offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
            <label className="field">Value (USD)<input className="input" name="value" type="number" min={0} /></label>
            <label className="field">Source<select className="input" name="source" defaultValue={campaignId ? 'outbound' : 'inbound'}>{['outbound', 'inbound', 'referral', 'partner', 'content'].map((s) => <option key={s}>{s}</option>)}</select></label>
            <div style={{ display: 'flex', gap: 8 }}><Button type="submit" variant="primary" disabled={pending}>Create deal</Button><Button onClick={() => setAdding(false)}>Cancel</Button></div>
          </form>
        </section>
      )}
      {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
    </div>
  );
}
