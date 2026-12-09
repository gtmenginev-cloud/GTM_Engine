'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Pill, S } from '@/components/design';
import { updateDeal } from '@/lib/actions/crm';
import { accountPath } from '@/lib/routes';

export type BoardDeal = {
  id: string; accountId: string; accountName: string; stage: string; valueUsd: number | null; source: string | null;
  offerName: string | null; ownerName: string | null; health: string | null; nextStep: string | null; banttKnown: number;
};
type Stage = 'Qualified meeting' | 'Discovery' | 'Scoping' | 'Proposal sent' | 'Negotiation' | 'Won' | 'Lost';
const OPEN: Stage[] = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation'];
const k$ = (n: number) => `$${Math.round(n / 1000)}k`;

/** A next step that belongs to an earlier stage (e.g. "Book discovery call" in Scoping) is flagged, not shown as fine. */
function nextStepFor(d: BoardDeal): [string, string] {
  const idx = OPEN.indexOf(d.stage as Stage);
  if (d.nextStep && idx > 1 && /discovery/i.test(d.nextStep)) return ['Next step out of date: set one for this stage', 'var(--color-warning)'];
  if (d.health === 'stalled') return ['Quiet, no reply in 2 weeks', 'var(--color-danger)'];
  if (d.health === 'at_risk') return [d.nextStep ? `At risk: ${d.nextStep}` : 'At risk', 'var(--color-danger)'];
  return [d.nextStep ?? 'No next step', d.nextStep ? 'var(--color-success)' : 'var(--color-warning)'];
}

/** Drag a card to another stage (CRM redesign spec). Moving out of Discovery still requires BANTT (server check in updateDeal). */
export function DealBoard({ deals, canEdit }: { deals: BoardDeal[]; canEdit: boolean }) {
  const [rows, setRows] = useState(deals);
  const [over, setOver] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const move = (id: string, to: Stage) => {
    const d = rows.find((x) => x.id === id);
    if (!d || d.stage === to) return;
    const before = rows;
    setRows(rows.map((x) => (x.id === id ? { ...x, stage: to } : x))); // optimistic
    start(async () => {
      const r = await updateDeal(id, { stage: to });
      if (r.ok) { setMsg({ text: `${d.accountName} moved to ${to}.`, ok: true }); router.refresh(); }
      else { setRows(before); setMsg({ text: r.error, ok: false }); }
    });
  };

  const column = (s: Stage, compact = false) => {
    const ds = rows.filter((d) => d.stage === s);
    return (
      <section key={s} aria-label={s}
        onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(s); } }}
        onDragLeave={() => setOver((o) => (o === s ? null : o))}
        onDrop={(e) => { e.preventDefault(); setOver(null); move(e.dataTransfer.getData('text/deal'), s); }}
        style={{ flex: compact ? '0 0 150px' : '0 0 230px', background: over === s ? 'var(--color-primary-soft)' : 'var(--color-surface-muted)', outline: over === s ? '2px dashed var(--color-primary)' : 'none', borderRadius: 8, padding: 10, minHeight: 120 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, color: 'var(--color-heading)', padding: '2px 0 8px' }}>
          <span>{s} <span style={{ color: 'var(--color-text-muted)', fontWeight: 500 }}>{ds.length}</span></span>
          {!compact && <span style={{ color: 'var(--color-text-muted)' }}>{k$(ds.reduce((x, d) => x + Number(d.valueUsd ?? 0), 0))}</span>}
        </div>
        {compact ? <div style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Drop here</div> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {ds.map((d) => {
              const [txt, color] = nextStepFor(d);
              const showBantt = OPEN.indexOf(d.stage as Stage) >= 1;
              return (
                <article key={d.id} draggable={canEdit} onDragStart={(e) => { e.dataTransfer.setData('text/deal', d.id); e.dataTransfer.effectAllowed = 'move'; }}
                  className="card" style={{ ...S.card, padding: 10, color: 'var(--color-text)', cursor: canEdit ? 'grab' : 'default', opacity: pending ? 0.8 : 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
                    <Link href={accountPath(d.accountId)} style={{ fontWeight: 600, color: 'var(--color-heading)' }}>{d.accountName}</Link>
                    <strong style={{ color: 'var(--color-heading)' }}>{d.valueUsd ? k$(d.valueUsd) : ''}</strong>
                  </div>
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '6px 0' }}>
                    {d.offerName && <Pill style={{ fontSize: 11 }}>{d.offerName}</Pill>}
                    {d.source && <Pill tone="neutral" style={{ fontSize: 11 }}>{d.source.charAt(0).toUpperCase() + d.source.slice(1)}</Pill>}
                    {showBantt && <Pill tone={d.banttKnown === 5 ? 'success' : 'warning'} style={{ fontSize: 11 }}>BANTT {d.banttKnown}/5</Pill>}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, color }}>{txt}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 4 }}>{d.ownerName ?? 'Unassigned'}</div>
                  {canEdit && (
                    <select aria-label={`Move ${d.accountName} to stage`} value={d.stage} onChange={(e) => move(d.id, e.target.value as Stage)}
                      style={{ marginTop: 6, width: '100%', font: '12px Inter,sans-serif', border: '1px solid var(--color-border-strong)', borderRadius: 4, background: 'var(--color-surface)' }}>
                      {[...OPEN, 'Won', 'Lost'].map((s2) => <option key={s2} value={s2}>{s2}</option>)}
                    </select>
                  )}
                </article>
              );
            })}
            {!ds.length && <div style={{ fontSize: 12, color: 'var(--color-text-muted)', padding: 6 }}>No deals</div>}
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      {msg && <div role="status" className={`tag ${msg.ok ? 'tag--primary' : 'tag--danger'}`} style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>{msg.text}</div>}
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', alignItems: 'flex-start', paddingBottom: 8 }}>
        {OPEN.map((s) => column(s))}
        {canEdit && column('Won', true)}
        {canEdit && column('Lost', true)}
      </div>
    </>
  );
}
