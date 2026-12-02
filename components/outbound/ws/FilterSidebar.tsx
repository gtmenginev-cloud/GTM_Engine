'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useOptimistic, useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { countFilters, toQuery, type FilterField, type Filters } from '@/lib/outbound/workspace/filters';
import { Menu } from './bits';
import { dispatch, toast, useWs } from './store';

/** Filters are the URL. Clicks show at once; the rows follow when the server answers. */
export function useUrlFilters(filters: Filters) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(filters);
  const set = (f: Filters) => start(() => {
    setShown(f);
    const q = toQuery(f);
    router.replace(q ? `${path}?${q}` : path, { scroll: false });
  });
  return { filters: shown, set, pending };
}

type Ctl = ReturnType<typeof useUrlFilters>;
const put = (f: Filters, key: string, values: string[]): Filters => {
  const rest = Object.fromEntries(Object.entries(f).filter(([k]) => k !== key));
  return values.length ? { ...rest, [key]: values } : rest;
};

export function FilterSidebar({ fields, ctl }: { fields: FilterField[]; ctl: Ctl }) {
  const { filters, set } = ctl;
  const [open, setOpen] = useState(false);
  const n = countFilters(filters);
  const text = (key: string, value: string) => { if ((filters[key]?.[0] ?? '') !== value.trim()) set(put(filters, key, value.trim() ? [value.trim()] : [])); };
  return (
    <aside className="ob-filters" aria-label="Filters">
      <div className="ob-filters__head">
        <h2 className="ob-filters__title">Filters{n > 0 && ` (${n})`}</h2>
        <button type="button" className="ob-link ob-filters__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>
        {n > 0 && <button type="button" className="ob-link" onClick={() => set(put({}, 'q', filters.q ?? []))}>Clear all</button>}
      </div>
      <div className="ob-filters__body" data-open={open}>
        {fields.filter((f) => f.type !== 'check').map((f) => f.type === 'text' ? (
          <label key={f.key} className="ob-filter">
            <span className="ob-filter__label">{f.label}</span>
            <input key={filters[f.key]?.[0] ?? ''} className="input" defaultValue={filters[f.key]?.[0] ?? ''} placeholder={f.placeholder} onBlur={(e) => text(f.key, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && text(f.key, e.currentTarget.value)} />
          </label>
        ) : (
          <details key={f.key} className="ob-filter" open={Boolean(filters[f.key])}>
            <summary className="ob-filter__label">{f.label}{filters[f.key] && ` (${filters[f.key].length})`}</summary>
            <div role="group" aria-label={f.label}>
              {f.options!.map((o) => {
                const on = filters[f.key]?.includes(o.value) ?? false;
                return <label key={o.value} className="ob-check"><input type="checkbox" checked={on} onChange={() => set(put(filters, f.key, on ? filters[f.key].filter((v) => v !== o.value) : [...(filters[f.key] ?? []), o.value]))} />{o.label}</label>;
              })}
            </div>
          </details>
        ))}
        {fields.filter((f) => f.type === 'check').map((f) => <label key={f.key} className="ob-check ob-filter"><input type="checkbox" checked={Boolean(filters[f.key])} onChange={() => set(put(filters, f.key, filters[f.key] ? [] : ['1']))} />{f.label}</label>)}
      </div>
    </aside>
  );
}

export function SearchBox({ ctl, label, placeholder }: { ctl: Ctl; label: string; placeholder: string }) {
  const q = ctl.filters.q?.[0] ?? '';
  return (
    <form role="search" className="ob-search" onSubmit={(e) => { e.preventDefault(); const v = String(new FormData(e.currentTarget).get('q') ?? '').trim(); ctl.set(put(ctl.filters, 'q', v ? [v] : [])); }}>
      <input key={q} name="q" type="search" className="input" aria-label={label} placeholder={placeholder} defaultValue={q} />
      <Button type="submit" variant="soft">Search</Button>
    </form>
  );
}

export function SavedSearches({ screen, ctl }: { screen: 'people' | 'companies'; ctl: Ctl }) {
  const saved = useWs().saved.filter((s) => s.screen === screen);
  const query = toQuery(ctl.filters);
  const open = (q: string) => {
    const p = new URLSearchParams(q);
    ctl.set(Object.fromEntries([...new Set(p.keys())].map((k) => [k, p.getAll(k)])));
  };
  return (
    <Menu label={`Saved searches${saved.length ? ` (${saved.length})` : ''}`} align="right">
      {(close) => (
        <div className="stack" style={{ gap: 8 }}>
          {!saved.length && <span className="muted">None yet. Set filters, then save them here.</span>}
          {saved.map((s) => (
            <div key={s.id} className="ob-saved">
              <button type="button" className="ob-link" aria-current={s.query === query || undefined} onClick={() => { open(s.query); close(); }}>{s.name}</button>
              <button type="button" className="ob-link" aria-label={`Delete saved search ${s.name}`} onClick={() => dispatch({ type: 'deleteSearch', id: s.id })}>×</button>
            </div>
          ))}
          <form className="row" onSubmit={(e) => {
            e.preventDefault();
            const name = String(new FormData(e.currentTarget).get('name') ?? '').trim();
            if (!name || !query) return;
            dispatch({ type: 'saveSearch', search: { id: crypto.randomUUID(), screen, name, query } });
            toast(`Saved "${name}"`);
            close();
          }}>
            <input name="name" className="input" style={{ width: 150 }} aria-label="Name of this search" placeholder="Name" maxLength={40} required disabled={!query} />
            <Button type="submit" size="sm" variant="soft" disabled={!query}>Save current</Button>
          </form>
          {!query && <span className="muted-sm">Nothing to save: no filter is set.</span>}
        </div>
      )}
    </Menu>
  );
}
