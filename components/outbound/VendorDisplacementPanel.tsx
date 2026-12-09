'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { S } from '@/components/design';
import { addN8nVendors, loadN8nStatus, runN8nStage } from '@/lib/actions/n8n';
import { N8N_COHORT_LABEL } from '@/lib/integrations/n8n/constants';
import { MAX_VENDORS, STAGES, STATUS_TABLES, type N8nStatus, type Stage } from '@/lib/integrations/n8n/contract';

/**
 * Vendor displacement (n8n) panel on the campaign page (PHASE_N8N_BRIDGE.md section 7; D56: inside the campaign
 * detail, as a tab). n8n researches and drafts; drafts arrive in the existing Inbox (cohort "(n8n)"), so there is no
 * second approval screen here. Status loads after the page renders (never blocking it). Run stage and Add vendors are
 * shown to operators only, and the server actions check the role again.
 */
const STAGE_LABEL: Record<Stage, string> = {
  '1a': '1a Vendor intake and score',
  '1b': '1b Client extraction',
  '1c': '1c Filter and match',
  '2': '2 Research brief',
  '3': '3 Drafting',
  sync: 'Sync drafts to GTM Engine',
};
const TABLE_LABEL: Record<(typeof STATUS_TABLES)[number], string> = { vendors: 'Vendors', mentions: 'Client mentions', accounts: 'Accounts', contacts: 'Contacts', sequences: 'Sequences' };
type Row = { name: string; website: string; reviewUrls: string };
const blank = (): Row => ({ name: '', website: '', reviewUrls: '' });

export function VendorDisplacementPanel({ canOperate }: { canOperate: boolean }) {
  const [status, setStatus] = useState<{ data: N8nStatus; fetchedAt: string } | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState<Stage | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [starting, startRun] = useTransition();
  const [adding, startAdd] = useTransition();

  const load = useCallback(() => loadN8nStatus().then((r) => {
    if (r.ok) { setStatus({ data: r.status, fetchedAt: r.fetchedAt }); setStatusError(null); }
    else setStatusError(r.error);
    setLoading(false);
  }), []);
  // Loaded after the page has rendered, so a slow or down n8n never blocks the campaign page.
  useEffect(() => { void load(); }, [load]);
  const refresh = () => { setLoading(true); void load(); };

  const run = (stage: Stage) =>
    startRun(async () => {
      const r = await runN8nStage({ stage });
      setConfirm(null);
      setMsg(r.ok ? { ok: true, text: `Stage ${STAGE_LABEL[stage]} started in n8n. It runs in the background; refresh the counts in a while.` } : { ok: false, text: r.error });
    });

  const filled = rows.filter((r) => r.name.trim() || r.website.trim() || r.reviewUrls.trim());
  const add = () =>
    startAdd(async () => {
      const r = await addN8nVendors({ vendors: filled.map((x) => ({ name: x.name, website: x.website, reviewUrls: x.reviewUrls })) });
      if (r.ok) {
        setRows([blank()]);
        setMsg({ ok: true, text: `${r.accepted} vendor${r.accepted === 1 ? '' : 's'} accepted; stage 1a starts in n8n.${r.skippedExisting.length ? ` Already known: ${r.skippedExisting.join(', ')}.` : ''}` });
      } else setMsg({ ok: false, text: r.error });
    });
  const setRow = (i: number, k: keyof Row, v: string) => setRows((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={{ ...S.muted, margin: 0 }}>
        n8n finds, researches and drafts; every draft comes to the Inbox for a named approver, passes the guards twice, and is sent to the test mailbox only.
        Data here is about real prospects, so the AI judge and Ask do not read it on the free Gemini tier.{' '}
        <Link href={`/inbox?cohort=${encodeURIComponent(N8N_COHORT_LABEL)}`}>Open the n8n drafts in the Inbox</Link>
      </p>
      {msg && <div role="status" style={{ background: msg.ok ? 'var(--color-success-soft)' : 'var(--color-danger-soft)', color: msg.ok ? 'var(--color-success)' : 'var(--color-danger)', borderRadius: 8, padding: '10px 14px', fontSize: 14, fontWeight: 600 }}>{msg.text}</div>}

      <section className="card" style={{ ...S.card, padding: 16 }} aria-labelledby="n8n-status">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 id="n8n-status" style={{ ...S.h2, margin: 0 }}>Pipeline in n8n</h2>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ ...S.muted, fontSize: 12 }} aria-live="polite">
              {loading ? 'Loading…' : status ? `Last updated ${new Date(status.fetchedAt).toLocaleTimeString()}${status.data.lastRunAt ? ` · last n8n run ${new Date(status.data.lastRunAt).toLocaleString()}` : ''}` : ''}
            </span>
            <Button size="sm" onClick={refresh} disabled={loading}>Refresh</Button>
          </span>
        </div>
        {statusError && <p role="alert" style={{ color: 'var(--color-danger)', fontWeight: 600, margin: '10px 0 0' }}>Could not load the n8n status: {statusError}</p>}
        {status && (
          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 10, fontSize: 13 }}>
            <thead><tr><th scope="col" style={{ textAlign: 'left', padding: 6 }}>Table</th><th scope="col" style={{ textAlign: 'right', padding: 6 }}>Total</th><th scope="col" style={{ textAlign: 'left', padding: 6 }}>By status</th></tr></thead>
            <tbody>
              {STATUS_TABLES.map((t) => {
                const c = status.data.tables[t];
                return (
                  <tr key={t} style={{ borderTop: '1px solid var(--color-border)' }}>
                    <th scope="row" style={{ textAlign: 'left', padding: 6, fontWeight: 600 }}>{TABLE_LABEL[t]}</th>
                    <td style={{ textAlign: 'right', padding: 6, fontWeight: 600 }}>{c.total.toLocaleString()}</td>
                    <td style={{ padding: 6 }}>{Object.entries(c.byStatus).map(([k, v]) => <span key={k} className="tag" style={{ marginRight: 4 }}>{k}: {v}</span>)}{!Object.keys(c.byStatus).length && <span style={S.muted}>none</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {canOperate ? (
        <>
          <section className="card" style={{ ...S.card, padding: 16 }} aria-labelledby="n8n-run">
            <h2 id="n8n-run" style={{ ...S.h2, margin: '0 0 8px' }}>Run a stage</h2>
            <p style={{ ...S.muted, margin: '0 0 10px', fontSize: 13 }}>Starts the stage in n8n and returns at once. Stage 1c and 2 spend Apollo credits in n8n.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {STAGES.map((s) => <Button key={s} size="sm" disabled={starting} onClick={() => setConfirm(s)}>{STAGE_LABEL[s]}</Button>)}
            </div>
            {confirm && (
              <div role="alertdialog" aria-labelledby="n8n-confirm" style={{ marginTop: 12, padding: 12, border: '1px solid var(--color-border)', borderRadius: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span id="n8n-confirm" style={{ fontWeight: 600 }}>Start {STAGE_LABEL[confirm]} in n8n?</span>
                <Button variant="primary" size="sm" disabled={starting} onClick={() => run(confirm)}>{starting ? 'Starting…' : 'Start'}</Button>
                <Button size="sm" disabled={starting} onClick={() => setConfirm(null)}>Cancel</Button>
              </div>
            )}
          </section>

          <section className="card" style={{ ...S.card, padding: 16 }} aria-labelledby="n8n-vendors">
            <h2 id="n8n-vendors" style={{ ...S.h2, margin: '0 0 8px' }}>Add vendors</h2>
            <p style={{ ...S.muted, margin: '0 0 10px', fontSize: 13 }}>Vendors that sell per-head teams. The vendor name stays internal: it is never shown to a prospect. Up to {MAX_VENDORS} rows.</p>
            <form onSubmit={(e) => { e.preventDefault(); add(); }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {rows.map((r, i) => (
                <fieldset key={i} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'minmax(140px,1fr) minmax(140px,1fr) minmax(200px,2fr) auto', gap: 8, alignItems: 'end' }}>
                  <legend className="visually-hidden">Vendor {i + 1}</legend>
                  <label className="field">Name<input className="input" value={r.name} onChange={(e) => setRow(i, 'name', e.target.value)} maxLength={200} /></label>
                  <label className="field">Website<input className="input" value={r.website} onChange={(e) => setRow(i, 'website', e.target.value)} placeholder="vendor.example" maxLength={253} /></label>
                  <label className="field">Review URLs (comma-separated)<input className="input" value={r.reviewUrls} onChange={(e) => setRow(i, 'reviewUrls', e.target.value)} maxLength={4000} /></label>
                  <Button size="sm" onClick={() => setRows((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [blank()]))} aria-label={`Remove vendor ${i + 1}`}>Remove</Button>
                </fieldset>
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                <Button size="sm" disabled={rows.length >= MAX_VENDORS} onClick={() => setRows((xs) => [...xs, blank()])}>Add a row</Button>
                <Button type="submit" variant="primary" size="sm" disabled={adding || !filled.length}>{adding ? 'Sending…' : `Send ${filled.length || ''} to n8n`}</Button>
              </div>
            </form>
          </section>
        </>
      ) : (
        <p style={S.muted}>Starting stages and adding vendors is for roles that run outbound campaigns.</p>
      )}
    </div>
  );
}
