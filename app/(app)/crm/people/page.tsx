import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { StatusBadge } from '@/components/StatusBadge';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath } from '@/lib/routes';

export const metadata = { title: 'People · GTM Engine' };

export default async function PeoplePage(props: PageProps<'/crm/people'>) {
  await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === 'string' ? sp.q : '';
  const db = await createClient();
  let query = db.from('people').select('id, full_name, title, email, email_status, committee_role, status, account_id, accounts(name)', { count: 'exact' }).order('full_name').limit(100);
  if (q) query = query.or(`full_name.ilike.%${q.replace(/[,()]/g, '')}%,title.ilike.%${q.replace(/[,()]/g, '')}%`);
  const { data, count } = await query;
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="People" subtitle={`${count ?? 0} contacts. Synthetic data.`} />
      <form className="row" method="get"><input className="input" name="q" defaultValue={q} placeholder="Name or title" style={{ maxWidth: 320 }} /><button className="btn btn--secondary" type="submit">Search</button></form>
      <div className="card table-wrap" style={{ padding: 0 }}>
        <table className="table">
          <thead><tr><th scope="col">Name</th><th scope="col">Title</th><th scope="col">Account</th><th scope="col">Committee</th><th scope="col">Email</th><th scope="col">Status</th></tr></thead>
          <tbody>{(data ?? []).map((p) => <tr key={p.id}><td>{p.full_name}</td><td>{p.title}</td><td><Link href={accountPath(p.account_id ?? '')}>{(p.accounts as unknown as { name: string } | null)?.name}</Link></td><td>{p.committee_role?.replace('_', ' ') ?? '-'}</td><td>{p.email} <span className="muted-sm">{p.email_status}</span></td><td><StatusBadge status={p.status} /></td></tr>)}</tbody>
        </table>
      </div>
    </main>
  );
}
