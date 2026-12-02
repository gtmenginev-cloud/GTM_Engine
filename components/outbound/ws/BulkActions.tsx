'use client';

import { useState } from 'react';
import { Button } from '@/components/Button';
import { runCompanyResearch } from '@/lib/actions/outbound-workspace';
import { splitBlocked } from '@/lib/outbound/workspace/state';
import { BLOCK_LABEL, type CompanyRow, type ListRow, type PersonRow, type Snap } from '@/lib/outbound/workspace/types';
import { Menu } from './bits';
import { plural } from './format';
import { dispatch, toast, useWs } from './store';

type Target = { kind: 'people'; rows: PersonRow[] } | { kind: 'companies'; rows: CompanyRow[] };
export const personSnap = (p: PersonRow, last?: string): Snap => ({ id: p.id, name: `${p.first_name} ${last ?? p.last_name_masked}`, sub: p.title, company: p.company_name });
const companySnap = (c: CompanyRow): Snap => ({ id: c.id, name: c.name, sub: c.domain, company: null });

/** Selection bar. Blocked rows may be listed, but never enrolled or researched; the message says how many were left out. */
export function BulkActionBar({ target, lists, sequences, canOperate, onClear }: { target: Target; lists: ListRow[]; sequences: { id: string; name: string }[]; canOperate: boolean; onClear: () => void }) {
  const ws = useWs();
  const [progress, setProgress] = useState<string | null>(null);
  const { rows, kind } = target;
  const snaps = target.kind === 'people' ? target.rows.map((p) => personSnap(p, ws.revealed[p.id]?.last_name)) : target.rows.map(companySnap);
  const modality = kind === 'people' ? 'contacts' : 'accounts';
  const mine = [...lists, ...ws.newLists].filter((l) => l.modality === modality);
  const noun: [string, string] = kind === 'people' ? ['person', 'people'] : ['company', 'companies'];

  const addTo = (l: ListRow) => { dispatch({ type: 'addToList', listId: l.id, rows: snaps }); toast(`${plural(snaps.length, ...noun)} added to "${l.name}" (mock)`); onClear(); };

  const enroll = (s: { id: string; name: string }) => {
    if (target.kind !== 'people') return;
    const { allowed, note } = splitBlocked(target.rows, BLOCK_LABEL);
    const ok = allowed.filter((p) => p.has_email);
    const noEmail = allowed.length - ok.length;
    if (ok.length) dispatch({ type: 'enroll', sequenceId: s.id, rows: ok.map((p) => personSnap(p, ws.revealed[p.id]?.last_name)) });
    toast(`${plural(ok.length, ...noun)} added to "${s.name}"${note}${noEmail ? `, ${noEmail} without an email` : ''} (mock). Every email still waits for approval.`, { tone: ok.length ? 'ok' : 'error' });
    if (ok.length) onClear();
  };

  const research = async () => {
    const { allowed, note } = splitBlocked(rows as (PersonRow | CompanyRow)[], BLOCK_LABEL);
    const ids = [...new Set(allowed.map((r) => ('last_name_masked' in r ? r.company?.id : r.id)).filter((x): x is string => Boolean(x)))];
    let done = 0;
    for (const id of ids) {
      setProgress(`Researching ${done + 1} of ${ids.length}…`);
      const r = await runCompanyResearch(id).catch(() => ({ ok: false as const, error: 'The server did not answer. Try again.' }));
      if (!r.ok) { toast(r.error, { tone: 'error' }); break; }
      dispatch({ type: 'research', result: r.data });
      done++;
    }
    setProgress(null);
    toast(`${plural(done, 'company', 'companies')} researched${note} (mock, no credits spent)`, { tone: done ? 'ok' : 'error' });
  };

  return (
    <div className="ob-bulk" role="region" aria-label="Actions for the selection">
      <strong role="status">{plural(rows.length, ...noun)} selected</strong>
      <Menu label="Add to list">
        {(close) => (
          <div className="stack" style={{ gap: 2 }}>
            {mine.map((l) => <button key={l.id} type="button" className="ob-menu__item" onClick={() => { addTo(l); close(); }}>{l.name}</button>)}
            <form className="row" style={{ paddingTop: 8 }} onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
              if (!name) return;
              const existing = mine.find((l) => l.name.toLowerCase() === name.toLowerCase());
              const list: ListRow = existing ?? { id: `new-${crypto.randomUUID()}`, name, modality, count: 0, updated_at: new Date().toISOString() };
              if (!existing) dispatch({ type: 'createList', list });
              addTo(list);
              close();
            }}>
              <input name="name" className="input" style={{ width: 150 }} placeholder="New list" aria-label="Name of a new list" maxLength={60} required />
              <Button type="submit" size="sm" variant="soft">Create and add</Button>
            </form>
          </div>
        )}
      </Menu>
      {kind === 'people' && (
        <Menu label="Add to sequence">
          {(close) => <div className="stack" style={{ gap: 2 }}>{sequences.map((s) => <button key={s.id} type="button" className="ob-menu__item" disabled={!canOperate} onClick={() => { enroll(s); close(); }}>{s.name}</button>)}</div>}
        </Menu>
      )}
      <Button size="sm" disabled={Boolean(progress) || !canOperate} onClick={research}>{progress ?? 'Run research'}</Button>
      <button type="button" className="ob-link" onClick={onClear}>Clear selection</button>
      {!canOperate && <span className="muted">Your role can add to lists only.</span>}
    </div>
  );
}
