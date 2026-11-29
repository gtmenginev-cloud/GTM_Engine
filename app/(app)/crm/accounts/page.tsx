import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath } from '@/lib/routes';

export const metadata = { title: 'Accounts · GTM Engine' };
const VIEWS = ['All', 'Target', 'Engaged', 'Open opportunity', 'Current client', 'Past client', 'Lost', 'Partner', 'Excluded'];

export default async function AccountsPage(props: PageProps<'/crm/accounts'>) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === 'string' ? sp.q : '';
  const lifecycle = typeof sp.lifecycle === 'string' ? sp.lifecycle : 'All';
  const page = Math.max(1, Number(sp.page ?? 1));
  const db = await createClient();
  let query = db.from('accounts').select('id, name, domain, industry, employees, region, lifecycle, tier, is_synthetic, account_locks(lock_type, until)', { count: 'exact' }).order('name').range((page - 1) * 50, page * 50 - 1);
  if (q) query = query.or(`name.ilike.%${q.replace(/[,()]/g, '')}%,domain.ilike.%${q.replace(/[,()]/g, '')}%`);
  if (lifecycle !== 'All') query = query.eq('lifecycle', lifecycle);
  const { data, count } = await query;
  const href = (o: Record<string, string | number>) => `/crm/accounts?${new URLSearchParams({ ...(q ? { q } : {}), lifecycle, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Accounts" subtitle="Lifecycle updates itself from deals, billing and replies. Synthetic data." />
      <form className="row" method="get">
        <input className="input" name="q" defaultValue={q} placeholder="Search name or domain" style={{ maxWidth: 320 }} />
        <input type="hidden" name="lifecycle" value={lifecycle} />
        <button className="btn btn--secondary" type="submit">Search</button>
      </form>
      <nav aria-label="Saved views" className="row">
        {VIEWS.map((v) => <Link key={v} href={`/crm/accounts?${new URLSearchParams({ ...(q ? { q } : {}), lifecycle: v })}`} className={`btn btn--sm ${v === lifecycle ? 'btn--primary' : 'btn--secondary'}`}>{v}</Link>)}
      </nav>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th scope="col">Account</th><th scope="col">Industry</th><th scope="col">Employees</th><th scope="col">Region</th><th scope="col">Lifecycle</th><th scope="col">Lock</th></tr></thead>
          <tbody>
            {(data ?? []).map((a) => {
              const lock = ([] as { lock_type: string; until: string | null }[]).concat((a.account_locks ?? []) as never).find((l) => l.lock_type !== 'none' && (!l.until || new Date(l.until) > new Date()));
              return (
                <tr key={a.id}>
                  <td><Link href={accountPath(a.id)} style={{ fontWeight: 600 }}>{a.name}</Link><div className="muted-sm">{a.domain}</div></td>
                  <td>{a.industry}</td><td>{a.employees}</td><td>{a.region}</td><td>{a.lifecycle}</td>
                  <td>{lock ? <StatusBadge status="blocked" label={`${lock.lock_type} lock`} /> : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row muted-sm">
        {count ?? 0} accounts · page {page}
        {page > 1 && <Link href={href({ page: page - 1 })}>Previous</Link>}
        {(count ?? 0) > page * 50 && <Link href={href({ page: page + 1 })}>Next</Link>}
      </div>
    </main>
  );
}
