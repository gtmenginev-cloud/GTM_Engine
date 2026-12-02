'use client';

import Link from 'next/link';
import { useEffect, useState, useTransition, type ReactNode } from 'react';
import { Button } from '@/components/Button';
import { ConfidenceIndicator } from '@/components/ConfidenceIndicator';
import { Drawer } from '@/components/Drawer';
import { Tag } from '@/components/Tag';
import { companyDetail, personDetail, runCompanyResearch } from '@/lib/actions/outbound-workspace';
import type { CompanyDetail } from '@/lib/outbound/workspace/loaders';
import { industryLabel } from '@/lib/outbound/workspace/filters';
import { SENIORITY_LABEL } from '@/lib/outbound/workspace/derive';
import type { Activity, Block, PersonRow, Result } from '@/lib/outbound/workspace/types';
import type { CompanyResearch, ResearchKind } from '@/lib/providers/research/types';
import { workspaceCompanyPath } from '@/lib/routes';
import { BlockBadge, ErrorState, LocalTabs, Skeleton, SourceLink } from './bits';
import { fmtDate, fmtNum, plural } from './format';
import { PersonName, RevealButton } from './RevealButton';
import { dispatch, toast, useWs } from './store';

/** Right-side record view: title, block notice and tabs. Used for companies and people. */
export function EntityDrawer<K extends string>({ title, sub, block, tabs, initialTab, onClose, children }: { title: ReactNode; sub?: ReactNode; block?: Block | null; tabs: { key: K; label: string }[]; initialTab?: K; onClose: () => void; children: (tab: K) => ReactNode }) {
  const [tab, setTab] = useState<K>(initialTab ?? tabs[0].key);
  return (
    <Drawer title={title} onClose={onClose} size="lg">
      {sub && <div className="muted" style={{ marginTop: -8 }}>{sub}</div>}
      {block && <BlockBadge block={block} full />}
      <LocalTabs tabs={tabs} active={tab} onChange={setTab} label="Details">{children(tab)}</LocalTabs>
    </Drawer>
  );
}

/** Loads a record for a drawer. `retry` runs it again after an error. */
function useDetail<T>(load: (id: string) => Promise<Result<T>>, id: string) {
  const [state, setState] = useState<Result<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    load(id).catch(() => ({ ok: false as const, error: 'The server did not answer.' })).then((r) => { if (live) setState(r); });
    return () => { live = false; };
  }, [load, id, attempt]);
  return { state, retry: () => { setState(null); setAttempt(attempt + 1); } };
}

const COMPANY_TABS = [{ key: 'overview', label: 'Overview' }, { key: 'people', label: 'People' }, { key: 'research', label: 'Research' }, { key: 'activity', label: 'Activity' }] as const;
export type CompanyTab = (typeof COMPANY_TABS)[number]['key'];
export const isCompanyTab = (t: unknown): t is CompanyTab => COMPANY_TABS.some((x) => x.key === t);

export function CompanyDrawer({ id, name, tab, canOperate, onClose }: { id: string; name?: string; tab?: CompanyTab; canOperate: boolean; onClose: () => void }) {
  const { state, retry } = useDetail(companyDetail, id);
  if (!state?.ok) return <Drawer title={name ?? 'Company'} onClose={onClose} size="lg">{state ? <ErrorState title="Could not load this company" message={state.error} onRetry={retry} /> : <Skeleton label="Loading company" />}</Drawer>;
  const { company: c, people, research, activity } = state.data;
  return (
    <EntityDrawer title={c.name} sub={c.about} block={c.block} tabs={[...COMPANY_TABS]} initialTab={tab} onClose={onClose}>
      {(t) => t === 'overview' ? (
        <dl className="kv" style={{ margin: 0 }}>
          <dt>Website</dt><dd><SourceLink url={c.website} /></dd>
          <dt>Industry</dt><dd>{industryLabel(c.industry) ?? '–'}</dd>
          <dt>Headcount</dt><dd>{fmtNum(c.employees)}{c.growth12 !== null && ` (${c.growth12 > 0 ? '+' : ''}${c.growth12}% in 12 months)`}</dd>
          <dt>Revenue</dt><dd>{c.revenue_printed ? `$${c.revenue_printed}` : '–'}</dd>
          <dt>Head office</dt><dd>{c.location ?? '–'}</dd>
          <dt>Founded</dt><dd>{c.founded ?? '–'}</dd>
          <dt>Technology</dt><dd>{c.tech.join(', ') || '–'}</dd>
          <dt>Saved contacts</dt><dd>{c.contacts}</dd>
          <dt>Last activity</dt><dd>{fmtDate(c.last_activity)}</dd>
        </dl>
      ) : t === 'people' ? <PeopleList people={people} canOperate={canOperate} /> : t === 'research' ? <ResearchTab id={c.id} stored={research} block={c.block} canOperate={canOperate} /> : <Timeline items={activity} />}
    </EntityDrawer>
  );
}

function PeopleList({ people, canOperate }: { people: CompanyDetail['people']; canOperate: boolean }) {
  if (!people.length) return <p className="muted">Apollo has no people for this company yet.</p>;
  return (
    <ul className="plain-list">
      {people.map((p) => (
        <li key={p.id} className="ob-fact">
          <span><span className="strong"><PersonName person={p} /></span> <span className="muted">{p.title}</span></span>
          <span className="row" style={{ gap: 20 }}><RevealButton person={p} field="email" canOperate={canOperate} /><RevealButton person={p} field="phone" canOperate={canOperate} /></span>
        </li>
      ))}
    </ul>
  );
}

const KINDS: [ResearchKind, string][] = [['client', 'Likely clients'], ['job', 'Open jobs'], ['news', 'Recent news'], ['tech', 'Technology']];

/** Facts with their source, confidence and date. Flagged facts stay visible with the reason and are not used in drafts. */
function ResearchTab({ id, stored, block, canOperate }: { id: string; stored: CompanyResearch; block: Block | null; canOperate: boolean }) {
  const here = useWs().research[id];
  const data = here && (!stored.ran_at || here.ran_at! > stored.ran_at) ? here : stored;
  const [busy, start] = useTransition();
  const run = () => start(async () => {
    const r = await runCompanyResearch(id);
    if (!r.ok) return toast(r.error, { tone: 'error' });
    dispatch({ type: 'research', result: r.data });
    toast(`Research finished: ${plural(r.data.items.length, 'fact')} (mock, no credits spent)`);
  });
  const flagged = data.items.filter((i) => i.gate_status === 'flagged').length;
  return (
    <>
      <div className="row-between" style={{ alignItems: 'center' }}>
        <span className="muted" role="status">{busy ? 'Reading sources…' : data.ran_at ? `${plural(data.items.length, 'fact')}, ${flagged} flagged · last run ${fmtDate(data.ran_at)}` : 'Not researched yet'}</span>
        <Button variant="primary" size="sm" disabled={busy || Boolean(block) || !canOperate} title={block?.reason} onClick={run}>{busy ? 'Running…' : data.ran_at ? 'Run research again' : 'Run research'}</Button>
      </div>
      {!data.ran_at && !busy && <p className="muted" style={{ margin: 0 }}>{block ? 'Research is off for blocked accounts.' : 'A live run would use 7 to 12 Firecrawl credits. This one is mock and free.'}</p>}
      {data.ran_at && KINDS.map(([kind, label]) => {
        const items = data.items.filter((i) => i.kind === kind);
        return (
          <section key={kind} aria-label={label}>
            <h3 className="ob-sub">{label} ({items.length})</h3>
            {!items.length && <p className="muted" style={{ margin: 0 }}>Nothing found.</p>}
            {items.map((i) => (
              <div key={i.id} className="ob-fact">
                <span className="row"><span className="strong">{i.title}</span>{i.gate_status === 'flagged' ? <Tag tone="warning">Flagged</Tag> : <Tag tone="success">Pass</Tag>}</span>
                {i.detail && <span>{i.detail}</span>}
                {i.gate_reason && <span className="ob-fact__gate">Rules gate: {i.gate_reason}.</span>}
                <span className="ob-fact__meta"><SourceLink url={i.source_url} /><ConfidenceIndicator value={i.confidence} />{i.published_at && <span>Published {fmtDate(i.published_at)}</span>}<span>Fetched {fmtDate(i.fetched_at)}</span></span>
              </div>
            ))}
          </section>
        );
      })}
    </>
  );
}

const KIND_LABEL: Record<Activity['kind'], string> = { email: 'Email', reply: 'Reply', call: 'Call', sequence: 'Sequence', deal: 'Deal', task: 'Task' };
function Timeline({ items }: { items: Activity[] }) {
  if (!items.length) return <p className="muted">No activity yet.</p>;
  return <dl className="ob-timeline">{items.map((a, i) => <div key={i} style={{ display: 'contents' }}><dt>{fmtDate(a.at)}</dt><dd><span className="strong">{KIND_LABEL[a.kind]}</span> · {a.text}</dd></div>)}</dl>;
}

const PERSON_TABS = [{ key: 'overview', label: 'Overview' }, { key: 'activity', label: 'Activity' }] as const;
export function PersonDrawer({ person, canOperate, onClose }: { person: PersonRow; canOperate: boolean; onClose: () => void }) {
  const { state, retry } = useDetail(personDetail, person.id);
  return (
    <EntityDrawer title={<PersonName person={person} />} sub={person.title} block={person.block} tabs={[...PERSON_TABS]} onClose={onClose}>
      {(t) => t === 'overview' ? (
        <dl className="kv" style={{ margin: 0 }}>
          <dt>Company</dt><dd>{person.company ? <Link href={workspaceCompanyPath(person.company.id)}>{person.company.name}</Link> : person.company_name ?? '–'}</dd>
          <dt>Seniority</dt><dd>{person.seniority ? SENIORITY_LABEL[person.seniority as keyof typeof SENIORITY_LABEL] : '–'}</dd>
          <dt>Department</dt><dd>{person.department ?? '–'}</dd>
          <dt>Head office</dt><dd>{person.company?.location ?? '–'}</dd>
          <dt>Email</dt><dd><RevealButton person={person} field="email" canOperate={canOperate} /></dd>
          <dt>Phone</dt><dd><RevealButton person={person} field="phone" canOperate={canOperate} /></dd>
        </dl>
      ) : !state ? <Skeleton rows={3} label="Loading activity" /> : !state.ok ? <ErrorState title="Could not load the activity" message={state.error} onRetry={retry} /> : <Timeline items={state.data.activity} />}
    </EntityDrawer>
  );
}
