import Link from 'next/link';
import { Pill, S } from '@/components/design';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath } from '@/lib/routes';

export const metadata = { title: 'People · GTM Engine' };

/** Sub-tabs by the lifecycle of the person's account (CRM redesign spec, 2 Dec). */
const TABS: { key: string; label: string; lifecycles: string[] | null; tag?: string }[] = [
  { key: 'committees', label: 'Buying committees', lifecycles: ['Open opportunity'] },
  { key: 'clients', label: 'Client contacts', lifecycles: ['Current client', 'Past client'] },
  { key: 'engaged', label: 'Engaged', lifecycles: ['Engaged'] },
  { key: 'prospects', label: 'Prospects', lifecycles: ['Target'], tag: 'Outbound' },
  { key: 'all', label: 'All', lifecycles: null },
];
const ROLES = ['champion', 'economic_buyer', 'technical_buyer', 'influencer', 'user', 'blocker'];
const EMAIL = ['verified', 'catch_all', 'unknown', 'invalid'];
const STATUS = ['active', 'moved', 'bounced', 'dnc'];
const PAGE = 50;
const clean = (s: string) => s.replace(/[,()%]/g, '');
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).replace('_', ' ');

export default async function PeoplePage(props: PageProps<'/crm/people'>) {
  await requireUser();
  const sp = await props.searchParams;
  const str = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  const q = str('q');
  const tab = TABS.find((t) => t.key === str('tab')) ?? TABS[0];
  const role = ROLES.includes(str('role')) ? str('role') : '';
  const email = EMAIL.includes(str('email')) ? str('email') : '';
  const status = STATUS.includes(str('status')) ? str('status') : '';
  const page = Math.max(1, Number(str('page') || 1));
  const db = await createClient();

  // `accounts!inner` lets us filter people by their account's lifecycle (PostgREST embedded filter).
  let query = db.from('people')
    .select('id, full_name, title, seniority, email, email_status, committee_role, status, account_id, accounts!inner(name, lifecycle)', { count: 'exact' })
    .order('full_name').range((page - 1) * PAGE, page * PAGE - 1);
  if (tab.lifecycles) query = query.in('accounts.lifecycle', tab.lifecycles);
  if (q) query = query.or(`full_name.ilike.%${clean(q)}%,title.ilike.%${clean(q)}%,email.ilike.%${clean(q)}%`);
  if (role) query = query.eq('committee_role', role);
  if (email) query = query.eq('email_status', email);
  if (status) query = query.eq('status', status);
  const { data, count } = await query;

  const rows = (data ?? []) as { id: string; full_name: string; title: string | null; seniority: string | null; email: string | null; email_status: string; committee_role: string | null; status: string; account_id: string | null; accounts: unknown }[];
  // Same email twice on this page = a duplicate person to merge (QA finding, 2 Dec).
  const seen = rows.reduce<Record<string, number>>((m, p) => (p.email ? { ...m, [p.email.toLowerCase()]: (m[p.email.toLowerCase()] ?? 0) + 1 } : m), {});
  const params = (o: Record<string, string | number>) => `/crm/people?${new URLSearchParams(Object.fromEntries(Object.entries({ tab: tab.key, q, role, email, status, ...o }).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [k, String(v)])))}`;

  return (
    <main style={{ ...S.main, gap: 16 }}>
      <PageHeader title="People" subtitle={`${count ?? 0} in ${tab.label.toLowerCase()}. Synthetic data.`} />
      <nav aria-label="People views" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid var(--color-border)' }}>
        {TABS.map((t) => (
          <Link key={t.key} href={`/crm/people?tab=${t.key}`} aria-current={t.key === tab.key ? 'page' : undefined}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 12px', font: '600 13px Inter,sans-serif', borderBottom: t.key === tab.key ? '2px solid var(--color-primary)' : '2px solid transparent', color: t.key === tab.key ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)' }}>
            {t.label}{t.tag && <Pill tone="warning" style={{ fontSize: 11 }}>{t.tag}</Pill>}
          </Link>
        ))}
      </nav>
      <form method="get" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="hidden" name="tab" value={tab.key} />
        <input className="input" name="q" defaultValue={q} placeholder="Name, title or email" aria-label="Search people" style={{ maxWidth: 240 }} />
        <select className="input" name="role" defaultValue={role} aria-label="Committee role" style={{ maxWidth: 180 }}>
          <option value="">Any committee role</option>{ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
        </select>
        <select className="input" name="email" defaultValue={email} aria-label="Email status" style={{ maxWidth: 160 }}>
          <option value="">Any email status</option>{EMAIL.map((r) => <option key={r} value={r}>{label(r)}</option>)}
        </select>
        <select className="input" name="status" defaultValue={status} aria-label="Contact status" style={{ maxWidth: 150 }}>
          <option value="">Any status</option>{STATUS.map((r) => <option key={r} value={r}>{r === 'dnc' ? 'Do not contact' : label(r)}</option>)}
        </select>
        <button className="btn btn--secondary" type="submit">Apply</button>
        {(q || role || email || status) && <Link href={`/crm/people?tab=${tab.key}`} style={{ fontSize: 13 }}>Clear</Link>}
      </form>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th scope="col">Name</th><th scope="col">Title</th><th scope="col">Account</th><th scope="col">Committee role</th><th scope="col">Email</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {rows.map((p) => {
              const acc = p.accounts as { name: string; lifecycle: string } | null;
              const dup = p.email && seen[p.email.toLowerCase()] > 1;
              return (
                <tr key={p.id}>
                  <td>{p.full_name}{dup && <Pill tone="danger" style={{ fontSize: 11, marginLeft: 6 }}>Possible duplicate</Pill>}</td>
                  <td>{p.title ?? '-'}</td>
                  <td>{p.account_id ? <Link href={accountPath(p.account_id)}>{acc?.name}</Link> : '-'}{tab.key === 'all' && acc && <div className="muted-sm">{acc.lifecycle}</div>}</td>
                  <td>{p.committee_role ? label(p.committee_role) : '-'}</td>
                  <td>{p.email ?? '-'} <span className="muted-sm">{p.email_status.replace('_', ' ')}</span></td>
                  <td><StatusBadge status={p.status} /></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="muted-sm">No people match these filters.</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 12, ...S.muted }}>
        Page {page} of {Math.max(1, Math.ceil((count ?? 0) / PAGE))}
        {page > 1 && <Link href={params({ page: page - 1 })}>Previous</Link>}
        {(count ?? 0) > page * PAGE && <Link href={params({ page: page + 1 })}>Next</Link>}
      </div>
    </main>
  );
}
