'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Menu } from './bits';
import { plural } from './format';
import { dispatch, useWs } from './store';

export type Col<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  /** Makes the column sortable. Unknown values (null) always sort last. */
  sort?: (row: T) => string | number | null;
  /** Cannot be hidden. */
  fixed?: boolean;
  /** Hidden until picked. */
  optional?: boolean;
  num?: boolean;
};

type Props<T> = {
  /** Key for the remembered column choice. */
  id: string;
  caption: string;
  rows: T[];
  columns: Col<T>[];
  rowId: (row: T) => string;
  rowName: (row: T) => string;
  noun: [one: string, many: string];
  selected?: string[];
  onSelect?: (ids: string[]) => void;
  pageSize?: number;
  initialSort?: { key: string; desc?: boolean };
  toolbar?: ReactNode;
  note?: ReactNode;
  empty: { title: string; text: ReactNode };
  picker?: boolean;
  busy?: boolean;
};

/** Dense table: sort, pages, selection and a column picker. Works on rows already loaded. */
export function DataTable<T>({ id, caption, rows, columns, rowId, rowName, noun, selected, onSelect, pageSize = 25, initialSort, toolbar, note, empty, picker = true, busy }: Props<T>) {
  const [sort, setSort] = useState<{ key: string; desc?: boolean } | null>(initialSort ?? null);
  const [page, setPage] = useState(0);
  const picked = useWs().columns[id];
  const visible = columns.filter((c) => c.fixed || (picked ? picked.includes(c.key) : !c.optional));

  const by = columns.find((c) => c.key === sort?.key)?.sort;
  const sorted = by
    ? [...rows].sort((a, b) => {
        const [x, y] = [by(a), by(b)];
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'en')) * (sort!.desc ? -1 : 1);
      })
    : rows;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const at = Math.min(page, pages - 1);
  const shown = sorted.slice(at * pageSize, (at + 1) * pageSize);

  const ids = shown.map(rowId);
  const sel = new Set(selected);
  const onPage = ids.filter((x) => sel.has(x)).length;
  const all = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (all.current) all.current.indeterminate = onPage > 0 && onPage < ids.length;
  });
  const toggle = (x: string) => onSelect!(sel.has(x) ? [...sel].filter((y) => y !== x) : [...sel, x]);
  const toggleAll = () => onSelect!(onPage === ids.length ? [...sel].filter((x) => !ids.includes(x)) : [...new Set([...sel, ...ids])]);
  const clickSort = (key: string) => { setSort(sort?.key === key ? (sort.desc ? null : { key, desc: true }) : { key }); setPage(0); };

  return (
    <div className="card ob-table" aria-busy={busy || undefined}>
      <div className="ob-table__bar">
        <span className="muted" role="status">{plural(rows.length, ...noun)}{note && <> · {note}</>}</span>
        <div className="row">
          {toolbar}
          {picker && (
            <Menu label="Columns" align="right">
              {() => (
                <fieldset className="ob-fieldset">
                  <legend>Show columns</legend>
                  {columns.filter((c) => !c.fixed).map((c) => (
                    <label key={c.key} className="ob-check">
                      <input type="checkbox" checked={visible.includes(c)} onChange={() => dispatch({ type: 'columns', table: id, keys: columns.filter((x) => !x.fixed && (x === c ? !visible.includes(c) : visible.includes(x))).map((x) => x.key) })} />{c.label}
                    </label>
                  ))}
                </fieldset>
              )}
            </Menu>
          )}
        </div>
      </div>
      {!rows.length ? <EmptyState title={empty.title}>{empty.text}</EmptyState> : (
        <>
          <div className="table-wrap" tabIndex={0} role="region" aria-label={caption}>
            <table className="table">
              <caption className="visually-hidden">{caption}</caption>
              <thead>
                <tr>
                  {onSelect && <th scope="col" className="ob-table__check"><input ref={all} type="checkbox" aria-label={`Select all ${shown.length} on this page`} checked={onPage === ids.length} onChange={toggleAll} /></th>}
                  {visible.map((c) => {
                    const dir = sort?.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined;
                    return (
                      <th key={c.key} scope="col" aria-sort={c.sort ? dir ?? 'none' : undefined} className={c.num ? 'ob-num' : undefined}>
                        {c.sort ? <button type="button" className="ob-sort" onClick={() => clickSort(c.key)}>{c.label}<span aria-hidden="true" className="ob-sort__dir">{dir ? (sort!.desc ? '↓' : '↑') : ''}</span></button> : c.label}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const x = rowId(r);
                  return (
                    <tr key={x} className={sel.has(x) ? 'ob-row--on' : undefined}>
                      {onSelect && <td className="ob-table__check"><input type="checkbox" aria-label={`Select ${rowName(r)}`} checked={sel.has(x)} onChange={() => toggle(x)} /></td>}
                      {visible.map((c) => <td key={c.key} className={c.num ? 'ob-num' : undefined}>{c.render(r)}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <nav aria-label={`${caption} pages`} className="ob-table__pages">
              <span className="muted" role="status">{at * pageSize + 1} to {Math.min((at + 1) * pageSize, rows.length)} of {rows.length}</span>
              <Button size="sm" disabled={at === 0} onClick={() => setPage(at - 1)}>Previous</Button>
              <Button size="sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
