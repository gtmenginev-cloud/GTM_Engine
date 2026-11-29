'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { Drawer } from '@/components/Drawer';
import { SectionCard } from '@/components/SectionCard';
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

export function DealPanel({ accountId, deals, offers, canEdit, campaignId }: { accountId: string; deals: Deal[]; offers: { id: string; name: string }[]; canEdit: boolean; campaignId: string | null }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const run = (p: Promise<{ ok: true } | { ok: false; error: string }>) => start(async () => { const r = await p; setMsg(r.ok ? 'Saved.' : r.error); if (r.ok) router.refresh(); });
  return (
    <div className="stack" style={{ gap: 12 }}>
      {deals.map((d) => (
        <SectionCard key={d.id} title={`Deal · ${d.name}`}>
          <dl className="kv" style={{ marginTop: 8, gridTemplateColumns: '110px 1fr' }}>
            <dt>Stage</dt><dd>{canEdit ? <select className="input" aria-label="Stage" defaultValue={d.stage} onChange={(e) => run(updateDeal(d.id, { stage: e.target.value as (typeof STAGES)[number] }))}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select> : d.stage}</dd>
            <dt>Value</dt><dd>{d.value_usd ? `$${Math.round(d.value_usd / 1000)}k` : '-'}</dd>
            <dt>Offer</dt><dd>{d.offerName ?? '-'}</dd>
            <dt>Source</dt><dd>{d.source ?? '-'}</dd>
          </dl>
          <form className="stack" style={{ gap: 6, marginTop: 10 }} action={(fd) => run(updateDeal(d.id, { bantt: Object.fromEntries(B.map(([k]) => [k, String(fd.get(k) ?? '')])), nextStep: String(fd.get('next') ?? '') }))}>
            <strong className="strong" style={{ fontSize: 13 }}>BANTT (required to leave Discovery)</strong>
            {B.map(([k, l]) => <label key={k} className="field">{l}<input className="input" name={k} defaultValue={d.bantt?.[k] ?? ''} disabled={!canEdit} /></label>)}
            <label className="field">Next step<input className="input" name="next" defaultValue={d.next_step ?? ''} disabled={!canEdit} /></label>
            {canEdit && <Button type="submit" disabled={pending}>Save BANTT</Button>}
          </form>
        </SectionCard>
      ))}
      {canEdit && (
        <SectionCard title="New deal" subtitle="Creates a qualified meeting (SQL). On a contacted account it counts as a qualified outcome.">
          <form className="stack" style={{ gap: 6, marginTop: 8 }} action={(fd) => run(createDeal({ accountId, name: String(fd.get('name')), offerId: (fd.get('offer') as string) || null, valueUsd: fd.get('value') ? Number(fd.get('value')) : null, source: String(fd.get('source')), campaignId }))}>
            <label className="field">Name<input className="input" name="name" required placeholder="Sprint Zero, low-code exit" /></label>
            <label className="field">Offer<select className="input" name="offer">{offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
            <label className="field">Value (USD)<input className="input" name="value" type="number" min={0} /></label>
            <label className="field">Source<select className="input" name="source" defaultValue={campaignId ? 'outbound' : 'inbound'}>{['outbound', 'inbound', 'referral', 'partner', 'content'].map((s) => <option key={s}>{s}</option>)}</select></label>
            <Button type="submit" variant="primary" disabled={pending}>Create deal</Button>
          </form>
        </SectionCard>
      )}
      {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
    </div>
  );
}
