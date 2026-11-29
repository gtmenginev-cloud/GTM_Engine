'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { ConfidenceIndicator } from '@/components/ConfidenceIndicator';
import { Drawer } from '@/components/Drawer';
import { StatusBadge } from '@/components/StatusBadge';
import { markReviewed, overrideAnswer } from '@/lib/actions/outbound';
import type { ResearchCell, ResearchRow } from '@/lib/outbound/campaign';
import { accountPath } from '@/lib/routes';

type Q = { key: string; question: string; stage: number };

const isSourceLink = (u: string | null) => Boolean(u && /^https?:\/\//.test(u));

export function ResearchTable({ campaignId, questions, rows, showCosts, canEdit }: { campaignId: string; questions: Q[]; rows: ResearchRow[]; showCosts: boolean; canEdit: boolean }) {
  const [open, setOpen] = useState<{ row: ResearchRow; q: Q; cell: ResearchCell | null } | null>(null);
  if (!rows.length) return <div className="card">No accounts yet. Use Add accounts to pull companies from Apollo or the CRM.</div>;

  return (
    <div className="card table-wrap" style={{ padding: 0 }}>
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Account</th>
            {questions.map((q) => <th key={q.key} scope="col" title={q.question}>{q.question.replace(/\?$/, '')}<div className="muted-sm">Stage {q.stage}</div></th>)}
            <th scope="col">Result</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.accountId}>
              <td style={{ minWidth: 180 }}>
                <Link href={accountPath(r.accountId, 'research')} style={{ fontWeight: 600 }}>{r.name}</Link>
                <div className="muted-sm">{r.domain}{r.industry ? ` · ${r.industry}` : ''}{r.employees ? ` · ${r.employees}` : ''}</div>
              </td>
              {questions.map((q) => {
                const c = r.cells[q.key] ?? null;
                const low = c && c.status === 'draft' && !c.reviewed;
                const notRun = !c && (r.stageReached < q.stage || r.status === 'queued' || r.status === 'researching');
                return (
                  <td key={q.key} style={{ padding: 4 }}>
                    <button type="button" className={`cell-btn${low ? ' cell--low' : ''}${c?.overridden ? ' cell--override' : ''}`} onClick={() => setOpen({ row: r, q, cell: c })} aria-label={`${r.name}: ${q.question}`}>
                      {c ? (
                        <>
                          <div style={{ fontWeight: 600, color: 'var(--color-heading)' }}>{c.value ?? 'Unknown'}</div>
                          <div className="row" style={{ gap: 4 }}>
                            <ConfidenceIndicator value={c.confidence} />
                            {c.overridden && <span className="muted-sm">· overridden</span>}
                            {c.author === 'claude' && <span className="muted-sm">· by Claude</span>}
                            {low && <span className="muted-sm" style={{ color: 'var(--color-warning)' }}>· Review</span>}
                          </div>
                        </>
                      ) : (
                        <span className="muted-sm">{notRun ? (r.status === 'stopped' || r.status === 'failed' ? 'Not run (stopped)' : 'Not run') : 'No answer'}</span>
                      )}
                    </button>
                  </td>
                );
              })}
              <td style={{ minWidth: 160 }}>
                <StatusBadge status={r.status} />
                {r.stopReason && <div className="muted-sm" style={{ marginTop: 4 }}>Stage {r.stageReached}: {r.stopReason}</div>}
              </td>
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
