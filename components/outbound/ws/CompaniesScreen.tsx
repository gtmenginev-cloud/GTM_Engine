'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { ButtonLink } from '@/components/Button';
import { COMPANY_FILTERS, industryLabel, type Filters } from '@/lib/outbound/workspace/filters';
import type { CompanyRow, ListRow } from '@/lib/outbound/workspace/types';
import { routes } from '@/lib/routes';
import { BlockBadge } from './bits';
import { BulkActionBar } from './BulkActions';
import { DataTable, type Col } from './DataTable';
import { CompanyDrawer, type CompanyTab } from './EntityDrawer';
import { FilterSidebar, SavedSearches, SearchBox, useUrlFilters } from './FilterSidebar';
import { fmtDate, fmtNum } from './format';
import { useWs } from './store';

type Open = { id: string; name?: string; tab?: CompanyTab } | null;

function Researched({ company }: { company: CompanyRow }) {
  const here = useWs().research[company.id];
  return <>{fmtDate(here?.ran_at ?? company.researched_at)}</>;
}

export function companyColumns(open: (o: Open) => void): Col<CompanyRow>[] {
  return [
    { key: 'name', label: 'Company', fixed: true, sort: (c) => c.name, render: (c) => <span className="ob-cell"><span className="ob-cell__row"><button type="button" className="ob-link" aria-haspopup="dialog" onClick={() => open({ id: c.id, name: c.name })}>{c.name}</button>{c.block && <BlockBadge block={c.block} />}</span>{c.block ? <span className="muted-sm">{c.block.reason}</span> : <span className="muted-sm">{c.domain}</span>}</span> },
    { key: 'industry', label: 'Industry', sort: (c) => industryLabel(c.industry), render: (c) => industryLabel(c.industry) ?? '–' },
    { key: 'headcount', label: 'Headcount', num: true, sort: (c) => c.employees, render: (c) => fmtNum(c.employees) },
    { key: 'revenue', label: 'Revenue', num: true, sort: (c) => c.revenue, render: (c) => (c.revenue_printed ? `$${c.revenue_printed}` : '–') },
    { key: 'location', label: 'Head office', sort: (c) => c.location, render: (c) => c.location ?? '–' },
    { key: 'tech', label: 'Technology', optional: true, render: (c) => c.tech.join(', ') || '–' },
    { key: 'growth', label: 'Growth, 12 months', optional: true, num: true, sort: (c) => c.growth12, render: (c) => (c.growth12 === null ? '–' : `${c.growth12}%`) },
    { key: 'contacts', label: 'Contacts', num: true, sort: (c) => c.contacts, render: (c) => c.contacts },
    { key: 'last', label: 'Last activity', optional: true, sort: (c) => c.last_activity, render: (c) => <span className="ob-nowrap">{fmtDate(c.last_activity)}</span> },
    { key: 'researched', label: 'Researched', sort: (c) => c.researched_at, render: (c) => <span className="ob-nowrap"><Researched company={c} /></span> },
  ];
}

export function CompaniesScreen({ rows, filters, lists, canOperate, open: initial }: { rows: CompanyRow[]; filters: Filters; lists: ListRow[]; canOperate: boolean; open: Open }) {
  const ctl = useUrlFilters(filters);
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<Open>(initial);
  const chosen = rows.filter((r) => picked.includes(r.id));
  const close = () => {
    setOpen(null);
    // Drop ?open= so a refresh does not bring the drawer back.
    const u = new URL(window.location.href);
    if (u.searchParams.has('open')) { u.searchParams.delete('open'); u.searchParams.delete('tab'); window.history.replaceState(null, '', u); }
  };
  return (
    <>
      <PageHeader title="Companies" subtitle="Companies we already hold facts for. Opening one costs nothing." actions={<ButtonLink to={routes.outboundProspect}>Find new companies</ButtonLink>} />
      <div className="ob-split">
        <FilterSidebar fields={COMPANY_FILTERS} ctl={ctl} />
        <div className="stack">
          <div className="row"><SearchBox ctl={ctl} label="Search companies" placeholder="Name or domain" /></div>
          {chosen.length > 0 && <BulkActionBar target={{ kind: 'companies', rows: chosen }} lists={lists} sequences={[]} canOperate={canOperate} onClear={() => setPicked([])} />}
          <DataTable id="companies" caption="Companies" rows={rows} columns={companyColumns(setOpen)} rowId={(c) => c.id} rowName={(c) => c.name} noun={['company', 'companies']} selected={chosen.map((r) => r.id)} onSelect={setPicked} busy={ctl.pending}
            initialSort={{ key: 'name' }} toolbar={<SavedSearches screen="companies" ctl={ctl} />} empty={{ title: 'No companies match', text: 'Remove a filter, or find new companies in Prospect search.' }} />
        </div>
      </div>
      {open && <CompanyDrawer key={open.id} {...open} canOperate={canOperate} onClose={close} />}
    </>
  );
}
