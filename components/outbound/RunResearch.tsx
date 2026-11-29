'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { Drawer } from '@/components/Drawer';
import { estimateResearch, kickWorker, startResearch, type EstimateView } from '@/lib/actions/outbound';

/** Shows the cost estimate before a run (RESEARCH_ENGINE.md), then queues jobs. Polls while jobs are active. */
export function RunResearch({ campaignId, newCount, total, jobs }: { campaignId: string; newCount: number; total: number; jobs: { queued: number; running: number; paused: number } }) {
  const [open, setOpen] = useState(false);
  const [onlyNew, setOnlyNew] = useState(newCount > 0);
  const [est, setEst] = useState<EstimateView | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const active = jobs.queued + jobs.running;

  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [active, router]);

  useEffect(() => {
    if (!open) return;
    setEst(null);
    estimateResearch(campaignId, { onlyNew }).then((r) => (r.ok ? setEst(r.estimate) : setMsg(r.error)));
  }, [open, onlyNew, campaignId]);

  const run = () =>
    start(async () => {
      const r = await startResearch(campaignId, { onlyNew });
      if (!r.ok) setMsg(r.error);
      else {
        setOpen(false);
        setMsg(`${r.queued} account${r.queued === 1 ? '' : 's'} queued. The table fills as each finishes.`);
        router.refresh();
      }
    });

  return (
    <>
      {active > 0 && (
        <span className="tag tag--primary" role="status">
          Researching: {jobs.running} running, {jobs.queued} queued
          <button type="button" className="btn btn--sm btn--secondary" style={{ marginLeft: 8 }} onClick={() => start(async () => { await kickWorker(); router.refresh(); })}>Process now</button>
        </span>
      )}
      {jobs.paused > 0 && <span className="tag tag--warning" role="status">{jobs.paused} paused (budget or kill switch)</span>}
      <Button variant="primary" onClick={() => setOpen(true)}>{newCount ? `Run research on ${newCount} new` : 'Run research'}</Button>
      {msg && <div role="status" className="toast" onClick={() => setMsg(null)}>{msg}</div>}
      {open && (
        <Drawer title="Run research" onClose={() => setOpen(false)}>
          <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
            <legend className="field">Accounts</legend>
            <label className="row"><input type="radio" checked={onlyNew} onChange={() => setOnlyNew(true)} /> New or failed only ({newCount})</label>
            <label className="row"><input type="radio" checked={!onlyNew} onChange={() => setOnlyNew(false)} /> All {total} (cached answers are reused, not re-bought)</label>
          </fieldset>
          {!est && !msg && <p className="muted">Estimating…</p>}
          {est && (
            <>
              <table className="table">
                <thead><tr><th scope="col">Stage</th><th scope="col">Questions</th><th scope="col">Credits per account</th></tr></thead>
                <tbody>
                  {est.stages.map((s) => (
                    <tr key={s.stage}><td>{s.stage} · {['Free checks', 'Cheap web', 'Full recipe'][s.stage]}</td><td>{s.questions.join(', ') || 'locks, exclusions, size, region'}</td><td>{s.firecrawlCredits}</td></tr>
                  ))}
                </tbody>
              </table>
              <dl className="kv">
                <dt>Accounts</dt><dd>{est.accounts}</dd>
                <dt>Firecrawl credits</dt><dd>up to {est.maxFirecrawl} ({est.perAccountFirecrawl} per account if every stage runs; accounts that stop early spend less)</dd>
                <dt>Model tokens</dt><dd>up to {est.maxTokens.toLocaleString()} (~${est.maxGeminiUsd} at paid-tier price; $0 on the free tier)</dd>
                {est.budgetLeft && (<><dt>Budget left (admin)</dt><dd>{est.budgetLeft.firecrawl} Firecrawl credits · ${est.budgetLeft.gemini} Gemini this month</dd></>)}
              </dl>
              {est.missingKeys.length > 0 && <div role="alert" className="tag tag--danger" style={{ whiteSpace: 'normal' }}>Cannot run: {est.missingKeys.join(' and ')} not set on the server.</div>}
              <Button variant="primary" onClick={run} disabled={pending || est.accounts === 0 || est.missingKeys.length > 0}>{pending ? 'Queuing…' : `Run on ${est.accounts} account${est.accounts === 1 ? '' : 's'}`}</Button>
            </>
          )}
        </Drawer>
      )}
    </>
  );
}
