'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { SENIORITY_LABEL } from '@/lib/outbound/workspace/derive';
import { industryLabel, PEOPLE_FILTERS, type Filters } from '@/lib/outbound/workspace/filters';
import type { ListRow, PersonRow } from '@/lib/outbound/workspace/types';
import { BlockBadge } from './bits';
import { BulkActionBar } from './BulkActions';
import { DataTable, type Col } from './DataTable';
import { CompanyDrawer, PersonDrawer } from './EntityDrawer';
import { FilterSidebar, SavedSearches, SearchBox, useUrlFilters } from './FilterSidebar';
import { fmtNum } from './format';
import { PersonName, RevealButton } from './RevealButton';

type Open = { person: PersonRow } | { company: { id: string; name: string } } | null;

/** Columns shared by the People screen and people lists. */
export function personColumns(canOperate: boolean, open: (o: Open) => void): Col<PersonRow>[] {
  return [
    { key: 'name', label: 'Name', fixed: true, sort: (p) => p.first_name, render: (p) => <button type="button" className="ob-link ob-nowrap" style={{ padding: 0 }} aria-haspopup="dialog" onClick={() => open({ person: p })}><PersonName person={p} /></button> },
    { key: 'title', label: 'Title', sort: (p) => p.title, render: (p) => <span className="ob-clip ob-title" title={p.title ?? undefined}>{p.title ?? '–'}</span> },
    { key: 'company', label: 'Company', sort: (p) => p.company_name, render: (p) => <span className="ob-cell__row">{p.company ? <button type="button" className="ob-link" style={{ padding: 0 }} aria-haspopup="dialog" onClick={() => open({ company: p.company! })}>{p.company.name}</button> : p.company_name ?? '–'}{p.block && <BlockBadge block={p.block} />}</span> },
    { key: 'email', label: 'Email', render: (p) => <RevealButton person={p} field="email" canOperate={canOperate} /> },
    { key: 'phone', label: 'Phone', render: (p) => <RevealButton person={p} field="phone" canOperate={canOperate} /> },
    { key: 'seniority', label: 'Seniority', optional: true, sort: (p) => p.seniority, render: (p) => (p.seniority ? SENIORITY_LABEL[p.seniority as keyof typeof SENIORITY_LABEL] : '–') },
    { key: 'department', label: 'Department', optional: true, sort: (p) => p.department, render: (p) => p.department ?? '–' },
    { key: 'industry', label: 'Industry', optional: true, sort: (p) => industryLabel(p.company?.industry ?? null), render: (p) => industryLabel(p.company?.industry ?? null) ?? '–' },
    { key: 'headcount', label: 'Headcount', optional: true, num: true, sort: (p) => p.company?.employees ?? null, render: (p) => fmtNum(p.company?.employees) },
    { key: 'revenue', label: 'Revenue', optional: true, num: true, sort: (p) => p.company?.revenue ?? null, render: (p) => (p.company?.revenue_printed ? `$${p.company.revenue_printed}` : '–') },
    { key: 'location', label: 'Head office', optional: true, sort: (p) => p.company?.location ?? null, render: (p) => p.company?.location ?? '–' },
    { key: 'saved', label: 'Saved contact', optional: true, sort: (p) => (p.saved ? 'Yes' : 'No'), render: (p) => (p.saved ? 'Yes' : 'No') },
  ];
}

/** The drawer that belongs to a table of people. */
export function PeopleDrawer({ open, canOperate, onClose }: { open: Open; canOperate: boolean; onClose: () => void }) {
  if (!open) return null;
  return 'person' in open ? <PersonDrawer person={open.person} canOperate={canOperate} onClose={onClose} /> : <CompanyDrawer id={open.company.id} name={open.company.name} canOperate={canOperate} onClose={onClose} />;
}

export function PeopleScreen({ rows, loaded, total, filters, lists, sequences, canOperate }: { rows: PersonRow[]; loaded: number; total: number; filters: Filters; lists: ListRow[]; sequences: { id: string; name: string }[]; canOperate: boolean }) {
  const ctl = useUrlFilters(filters);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Open>(null);
  // Rows filtered out are no longer part of the selection.
  const chosen = rows.filter((r) => picked.includes(r.id));
  return (
    <>
      <PageHeader title="People" subtitle="Searching is free. Emails and phones stay masked until you reveal one." />
      <div className="ob-split">
        <FilterSidebar fields={PEOPLE_FILTERS} ctl={ctl} />
        <div className="stack">
          <div className="row"><SearchBox ctl={ctl} label="Search people" placeholder="Name, title or company" /></div>
          {chosen.length > 0 && <BulkActionBar target={{ kind: 'people', rows: chosen }} lists={lists} sequences={sequences} canOperate={canOperate} onClear={() => setPicked([])} />}
          <DataTable id="people" caption="People" rows={rows} columns={personColumns(canOperate, setOpen)} rowId={(p) => p.id} rowName={(p) => `${p.first_name} ${p.last_name_masked}`} noun={['person', 'people']} selected={chosen.map((r) => r.id)} onSelect={setPicked} busy={ctl.pending}
            note={total > loaded ? `first ${loaded} of ${total}, narrow the filters to see the rest` : undefined} toolbar={<SavedSearches screen="people" ctl={ctl} />}
            empty={{ title: 'No people match', text: 'Remove a filter or try a shorter search.' }} />
        </div>
      </div>
      <PeopleDrawer open={open} canOperate={canOperate} onClose={() => setOpen(null)} />
    </>
  );
}
