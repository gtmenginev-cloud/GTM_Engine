'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import type React from 'react';
import { Button } from '@/components/Button';
import { ConfidenceIndicator } from '@/components/ConfidenceIndicator';
import { Drawer } from '@/components/Drawer';
import { markReviewed, overrideAnswer } from '@/lib/actions/outbound';
import type { ResearchCell, ResearchRow } from '@/lib/outbound/campaign';
import { accountPath } from '@/lib/routes';

type Q = { key: string; question: string; stage: number; label?: string };

const isSourceLink = (u: string | null) => Boolean(u && /^https?:\/\//.test(u));

const RESULT_TONE: Record<string, [string, string]> = { Warm: ['var(--color-primary-soft)', 'var(--color-primary-strong)'], Pass: ['var(--color-success-soft)', 'var(--color-success)'], Review: ['var(--color-warning-soft)', 'var(--color-warning)'], Fail: ['var(--color-danger-soft)', 'var(--color-danger)'], Queued: ['var(--color-surface-muted)', 'var(--color-text-secondary)'] };
const th: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--color-text-muted)', textAlign: 'left', padding: '8px 10px', background: 'var(--color-surface-muted)' };
const td: React.CSSProperties = { fontSize: 13, padding: 10, borderTop: '1px solid var(--color-divider)', verticalAlign: 'top' };
const src: React.CSSProperties = { display: 'block', fontSize: 11, color: 'var(--color-text-muted)', marginTop: 2 };

/** Research table (design/screens/Outbound-Campaign.dc.html): value with source and confidence; low-confidence cells amber. */
export function ResearchTable({ campaignId, questions, rows, showCosts, canEdit }: { campaignId: string; questions: Q[]; rows: ResearchRow[]; showCosts: boolean; canEdit: boolean }) {
  const [open, setOpen] = useState<{ row: ResearchRow; q: Q; cell: ResearchCell | null } | null>(null);
  if (!rows.length) return <div className="card" style={{ padding: 16 }}>No accounts yet. Use Add accounts to pull companies from Apollo or the CRM.</div>;
  return (
    <div className="card" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
        <thead><tr><th style={th}>Account</th>{questions.map((q) => <th key={q.key} style={th} title={q.question}>{q.label ?? q.question}</th>)}<th style={th}>Warm path</th><th style={th}>Result</th></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.accountId}>
              <td style={td}><Link href={accountPath(r.accountId, 'research')} style={{ fontWeight: 600 }}>{r.name}</Link><span style={src}>{r.industry ?? ''}{r.employees ? ` · ${r.employees} people` : ''}</span></td>
              {questions.map((q) => {
                const c = r.cells[q.key] ?? null;
                const unknown = !c || !c.value || /^(unknown|unconfirmed)$/i.test(c.value);
                const amber = c && ((c.status === 'draft' && !c.reviewed) || (c.confidence > 0 && c.confidence < 75) || (unknown && c.sourceLabel !== '-'));
                return (
                  <td key={q.key} style={{ ...td, padding: 0, background: amber ? 'var(--color-warning-soft)' : undefined }}>
                    <button type="button" onClick={() => setOpen({ row: r, q, cell: c })} aria-label={`${r.name}: ${q.question}`}
                      style={{ all: 'unset', cursor: 'pointer', display: 'block', padding: 10, width: '100%', boxSizing: 'border-box', boxShadow: c?.overridden ? 'inset 3px 0 0 var(--color-primary)' : undefined }}>
                      {c ? (
                        <>
                          <span style={{ color: 'var(--color-text)' }}>{c.value ?? 'Unknown'}</span>
                          <span style={src}>{c.overridden ? 'Overridden by a person' : c.author === 'claude' ? `By Claude · ${c.confidence}` : c.sourceLabel === '-' || (!c.sourceLabel && unknown) ? '-' : `${c.sourceLabel ?? (c.sourceUrl ? new URL(c.sourceUrl.startsWith('http') ? c.sourceUrl : 'https://crm.local').hostname : 'Source')}${c.confidence ? ` · ${c.confidence}` : ''}`}{c.status === 'draft' && !c.reviewed ? ' · review' : ''}</span>
                        </>
                      ) : <span style={{ ...src, marginTop: 0 }}>{r.status === 'stopped' || r.status === 'failed' ? 'Not run (stopped)' : 'Not run'}</span>}
                    </button>
                  </td>
                );
              })}
              <td style={td}>{r.warmPath}</td>
              <td style={td}><span title={r.stopReason ?? undefined} style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: RESULT_TONE[r.result][0], color: RESULT_TONE[r.result][1] }}>{r.result}</span>{r.stopReason && <span style={src}>{r.stopReason}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {open && <CellDrawer campaignId={campaignId} {...open} showCosts={showCosts} canEdit={canEdit} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CellDrawer({ campaignId, row, q, cell, showCosts, canEdit, onClose }: { campaignId: string; row: ResearchRow; q: Q; cell: ResearchCell | null; showCosts: boolean; canEdit: boolean; onClose: () => void }) {
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (fd: FormData) =>
    start(async () => {
      const r = await overrideAnswer({ answerId: cell?.id ?? null, accountId: row.accountId, campaignId, questionKey: q.key, value: String(fd.get('value')), sourceUrl: (fd.get('source') as string) || null, note: (fd.get('note') as string) || null });
      if (!r.ok) setErr(r.error);
      else onClose();
    });
  const review = () =>
    start(async () => {
      if (!cell?.id) return;
      const r = await markReviewed(cell.id, campaignId);
      if (!r.ok) setErr(r.error);
      else onClose();
    });

  return (
    <Drawer title={<>{q.question}<div className="muted-sm" style={{ fontWeight: 400 }}>{row.name}</div></>} onClose={onClose}>
      {cell ? (
        <>
          <dl className="kv">
            <dt>Answer</dt><dd style={{ fontWeight: 600 }}>{cell.value ?? 'Unknown'}</dd>
            <dt>Confidence</dt><dd><ConfidenceIndicator value={cell.confidence} /></dd>
            <dt>Source</dt>
            <dd>{isSourceLink(cell.sourceUrl) ? <a href={cell.sourceUrl!} target="_blank" rel="noopener noreferrer">{cell.sourceUrl}</a> : cell.sourceUrl ?? 'None (cannot be cited externally)'}</dd>
            <dt>By</dt><dd>{cell.overridden ? 'A person (override)' : cell.author === 'claude' ? 'Claude (MCP connector)' : 'Research agent'}{cell.reviewed && !cell.overridden ? ' · reviewed' : ''}</dd>
            <dt>Retrieved</dt><dd>{cell.retrievedAt ? new Date(cell.retrievedAt).toLocaleString() : '-'}</dd>
            <dt>Expires</dt><dd>{cell.expiresAt ? new Date(cell.expiresAt).toLocaleDateString() : '-'}</dd>
            {showCosts && cell.cost && (<><dt>Cost (admin)</dt><dd>{String(cell.cost.firecrawl_credits ?? 0)} credits · {String(cell.cost.tokens ?? 0)} tokens</dd></>)}
            {cell.cost?.grounding === 'unverified_quote' && (<><dt>Check</dt><dd style={{ color: 'var(--color-warning)' }}>Quote not found on the cited page; confidence capped at 40.</dd></>)}
          </dl>
          {cell.quote && <blockquote className="quote">{cell.quote}</blockquote>}
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>Not researched yet{row.stopReason ? `: the account stopped at stage ${row.stageReached} (${row.stopReason})` : ''}.</p>
      )}
      {err && <div role="alert" className="tag tag--danger" style={{ whiteSpace: 'normal' }}>{err}</div>}
      {canEdit && !editing && (
        <div className="row">
          <Button variant="primary" onClick={() => setEditing(true)}>Correct this answer</Button>
          {cell?.id && cell.status === 'draft' && !cell.reviewed && <Button onClick={review} disabled={pending}>Mark reviewed</Button>}
        </div>
      )}
      {canEdit && editing && (
        <form action={save} className="stack" style={{ gap: 10 }}>
          <label className="field">Correct value<input className="input" name="value" required defaultValue={cell?.value ?? ''} /></label>
          <label className="field">Source URL (needed if this will be cited)<input className="input" name="source" type="url" defaultValue={isSourceLink(cell?.sourceUrl ?? null) ? cell!.sourceUrl! : ''} /></label>
          <label className="field">Note<input className="input" name="note" placeholder="How you know" /></label>
          <p className="muted-sm" style={{ margin: 0 }}>Saved with your name and shown as overridden. The agent never overwrites it.</p>
          <div className="row"><Button variant="primary" type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save override'}</Button><Button onClick={() => setEditing(false)}>Cancel</Button></div>
        </form>
      )}
    </Drawer>
  );
}
