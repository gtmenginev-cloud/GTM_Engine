'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { StatusBadge } from '@/components/StatusBadge';
import { runGatesForCampaign } from '@/lib/actions/gates';
import { draftForCampaign } from '@/lib/actions/inbox';
import type { GateBoard } from '@/lib/gates/board';
import { accountPath } from '@/lib/routes';

/** Accounts by gate: every account shows where it stands and why. An account cannot be contacted until all 7 pass. */
export function GatesView({ campaignId, board, canRun }: { campaignId: string; board: GateBoard; canRun: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<number | 'all'>('all');
  const run = () => start(async () => { const r = await runGatesForCampaign(campaignId); setMsg(r.ok ? `Gates run for ${r.ran} accounts.` : r.error); });
  const draft = () => start(async () => {
    const r = await draftForCampaign(campaignId);
    setMsg(r.ok ? `${r.drafted} draft${r.drafted === 1 ? '' : 's'} sent to the Inbox · ${r.blocked} blocked at a gate${r.skipped.length ? ` · skipped: ${[...new Set(r.skipped)].join('; ')}` : ''}` : r.error);
  });
  const shown = board.accounts.filter((a) => filter === 'all' || a.firstOpen === filter);

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <p className="muted" style={{ margin: 0 }}>An account cannot be contacted until all 7 gates pass. Each gate records pass, fail or blocked with a reason.</p>
        {canRun && (
          <span className="row">
            <Button onClick={run} disabled={pending}>{pending ? 'Working…' : 'Run gates'}</Button>
            <Button variant="primary" onClick={draft} disabled={pending}>Map committee and draft</Button>
          </span>
        )}
      </div>
      {msg && <div role="status" className="tag tag--primary" style={{ whiteSpace: 'normal' }}>{msg}</div>}
      <div className="row" role="group" aria-label="Filter by first open gate">
        <Button size="sm" variant={filter === 'all' ? 'primary' : 'secondary'} onClick={() => setFilter('all')}>All {board.accounts.length}</Button>
        {board.gates.map((g) => (
          <Button key={g.gate} size="sm" variant={filter === g.gate ? 'primary' : 'secondary'} onClick={() => setFilter(g.gate)}>
            {g.gate} {g.name}: {g.pass} pass · {g.fail} fail
          </Button>
        ))}
        <Button size="sm" variant={filter === null ? 'primary' : 'secondary'} onClick={() => setFilter(null as unknown as number)}>Ready to contact</Button>
      </div>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th scope="col">Account</th>{board.gates.map((g) => <th key={g.gate} scope="col">{g.gate}. {g.name}</th>)}</tr></thead>
          <tbody>
            {shown.map((a) => (
              <tr key={a.accountId}>
                <td><Link href={accountPath(a.accountId)} style={{ fontWeight: 600 }}>{a.name}</Link>{!a.results.length && <div className="muted-sm">Gates not run</div>}</td>
                {board.gates.map((g) => {
                  const r = a.results.find((x) => x.gate === g.gate);
                  return <td key={g.gate} style={{ minWidth: 130 }}>{r ? <><StatusBadge status={r.result} /><div className="muted-sm" style={{ marginTop: 4 }}>{r.reason}</div></> : <span className="muted-sm">-</span>}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
