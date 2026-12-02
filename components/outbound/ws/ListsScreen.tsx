'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/Button';
import { Tag } from '@/components/Tag';
import type { CompanyRow, ListRow, PersonRow, Snap } from '@/lib/outbound/workspace/types';
import { listPath, routes } from '@/lib/routes';
import { BulkActionBar } from './BulkActions';
import { companyColumns } from './CompaniesScreen';
import { DataTable } from './DataTable';
import { CompanyDrawer } from './EntityDrawer';
import { fmtDate, plural } from './format';
import { PeopleDrawer, personColumns } from './PeopleScreen';
import { dispatch, toast, useWs } from './store';

const KIND = { contacts: 'People', accounts: 'Companies' } as const;

export function ListsScreen({ lists }: { lists: ListRow[] }) {
  const ws = useWs();
  const rows = [...ws.newLists, ...lists];
  // A person added here who was in the list already is counted once only on the list page; the sum here is an upper bound.
  const create = (form: HTMLFormElement) => {
    const f = new FormData(form);
    const name = String(f.get('name') ?? '').trim();
    if (!name) return;
    if (rows.some((l) => l.name.toLowerCase() === name.toLowerCase())) return toast(`There is already a list called "${name}".`, { tone: 'error' });
    dispatch({ type: 'createList', list: { id: `new-${crypto.randomUUID()}`, name, modality: f.get('modality') === 'accounts' ? 'accounts' : 'contacts', count: 0, updated_at: new Date().toISOString() } });
    toast(`List "${name}" created (mock)`);
    form.reset();
  };
  return (
    <>
      <PageHeader title="Lists" subtitle="Groups of people or companies. Add to a list from the People and Companies screens." actions={
        <form className="row" onSubmit={(e) => { e.preventDefault(); create(e.currentTarget); }}>
          <input name="name" className="input" style={{ width: 180 }} aria-label="New list name" placeholder="New list name" maxLength={60} required />
          <select name="modality" className="input" style={{ width: 130 }} aria-label="What the list holds"><option value="contacts">People</option><option value="accounts">Companies</option></select>
          <Button type="submit" variant="primary">Create list</Button>
        </form>
      } />
      <DataTable id="lists" caption="Lists" picker={false} rows={rows} rowId={(l) => l.id} rowName={(l) => l.name} noun={['list', 'lists']} empty={{ title: 'No lists yet', text: 'Create the first one above.' }} columns={[
        { key: 'name', label: 'List', fixed: true, sort: (l) => l.name, render: (l) => <Link href={listPath(l.id)} className="strong">{l.name}</Link> },
        { key: 'kind', label: 'Holds', fixed: true, sort: (l) => KIND[l.modality], render: (l) => KIND[l.modality] },
        { key: 'count', label: 'In list', fixed: true, num: true, sort: (l) => l.count + (ws.listAdds[l.id]?.length ?? 0), render: (l) => <>{l.count}{ws.listAdds[l.id] && <span className="muted-sm"> + {ws.listAdds[l.id].length} added here</span>}</> },
        { key: 'updated', label: 'Updated', fixed: true, sort: (l) => l.updated_at, render: (l) => fmtDate(l.updated_at) },
      ]} />
    </>
  );
}

/** One list. Members from the provider use the full table; rows added in this browser are shown with their saved summary. */
export function ListDetail({ id, list: known, people, companies, sequences, lists, canOperate }: { id: string; list: ListRow | null; people: PersonRow[]; companies: CompanyRow[]; sequences: { id: string; name: string }[]; lists: ListRow[]; canOperate: boolean }) {
  const ws = useWs();
  const [picked, setPicked] = useState<string[]>([]);
  const [openPerson, setOpenPerson] = useState<Parameters<typeof PeopleDrawer>[0]['open']>(null);
  const [openCompany, setOpenCompany] = useState<{ id: string; name?: string } | null>(null);
  const list = known ?? ws.newLists.find((l) => l.id === id);
  const back = <Link href={routes.outboundLists} className="ob-link">← All lists</Link>;
  if (!list) return <>{back}<EmptyState title="List not found">It may have been made in another browser, or cleared with Reset mock data.</EmptyState></>;
  const isPeople = list.modality === 'contacts';
  const there = new Set([...people, ...companies].map((r) => r.id));
  const added: Snap[] = (ws.listAdds[id] ?? []).filter((s) => !there.has(s.id));
  const chosenP = people.filter((p) => picked.includes(p.id));
  const chosenC = companies.filter((c) => picked.includes(c.id));
  const total = there.size + added.length;
  return (
    <>
      {back}
      <PageHeader title={list.name} subtitle={<>{plural(total, isPeople ? 'person' : 'company', isPeople ? 'people' : 'companies')} · updated {fmtDate(list.updated_at)}</>} />
      {!total && <EmptyState title="This list is empty">Select rows on the <Link href={isPeople ? routes.outboundPeople : routes.outboundCompanies}>{isPeople ? 'People' : 'Companies'}</Link> screen and choose Add to list.</EmptyState>}
      {isPeople && chosenP.length > 0 && <BulkActionBar target={{ kind: 'people', rows: chosenP }} lists={lists} sequences={sequences} canOperate={canOperate} onClear={() => setPicked([])} />}
      {!isPeople && chosenC.length > 0 && <BulkActionBar target={{ kind: 'companies', rows: chosenC }} lists={lists} sequences={[]} canOperate={canOperate} onClear={() => setPicked([])} />}
      {people.length > 0 && <DataTable id="people" caption={`People in ${list.name}`} rows={people} columns={personColumns(canOperate, setOpenPerson)} rowId={(p) => p.id} rowName={(p) => `${p.first_name} ${p.last_name_masked}`} noun={['person', 'people']} selected={chosenP.map((p) => p.id)} onSelect={setPicked} empty={{ title: '', text: '' }} />}
      {companies.length > 0 && <DataTable id="companies" caption={`Companies in ${list.name}`} rows={companies} columns={companyColumns(setOpenCompany)} rowId={(c) => c.id} rowName={(c) => c.name} noun={['company', 'companies']} selected={chosenC.map((c) => c.id)} onSelect={setPicked} empty={{ title: '', text: '' }} />}
      {added.length > 0 && (
        <DataTable id="added" caption="Added in this browser" picker={false} rows={added} rowId={(s) => s.id} rowName={(s) => s.name} noun={['added here', 'added here']} toolbar={<Tag tone="warning">Mock</Tag>} empty={{ title: '', text: '' }} columns={[
          { key: 'name', label: 'Name', fixed: true, sort: (s) => s.name, render: (s) => <span className="strong">{s.name}</span> },
          { key: 'sub', label: isPeople ? 'Title' : 'Domain', fixed: true, render: (s) => s.sub ?? '–' },
          ...(isPeople ? [{ key: 'company', label: 'Company', fixed: true, render: (s: Snap) => s.company ?? '–' }] : []),
        ]} />
      )}
      <PeopleDrawer open={openPerson} canOperate={canOperate} onClose={() => setOpenPerson(null)} />
      {openCompany && <CompanyDrawer {...openCompany} canOperate={canOperate} onClose={() => setOpenCompany(null)} />}
    </>
  );
}
