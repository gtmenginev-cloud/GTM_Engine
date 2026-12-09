import Link from 'next/link';
import type { ReactNode } from 'react';
import { Btn, PageTitle, Pill, S } from '@/components/design';
import { NewAccountButton } from '@/components/crm/NewAccount';
import { can, type Role } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath, routes } from '@/lib/routes';

export const metadata = { title: 'Accounts · GTM Engine' };
/** Sub-tabs (CRM redesign spec, 2 Dec): sellers land on their clients; outbound targets live in their own tagged tab. */
const TABS: { key: string; label: string; tag?: string }[] = [
  { key: 'Current client', label: 'Current clients' },
  { key: 'Open opportunity', label: 'Open opportunities' },
  { key: 'Engaged', label: 'Engaged' },
  { key: 'Past client', label: 'Past clients' },
  { key: 'Target', label: 'Targeted', tag: 'Outbound' },
];
const MORE = ['Excluded', 'All'];
const VIEWS = [...TABS.map((t) => t.key), ...MORE];
type Col = 'Account' | 'Lifecycle' | 'Offering' | 'Tier' | 'Owner' | 'Lock' | 'Last touch' | 'Source' | 'Data';
/** At most 7 columns per tab so the table fits without scrolling sideways. */
const COLS: Record<string, Col[]> = {
  'Current client': ['Account', 'Offering', 'Owner', 'Last touch', 'Data'],
  'Open opportunity': ['Account', 'Offering', 'Owner', 'Last touch', 'Lock'],
  Engaged: ['Account', 'Offering', 'Owner', 'Last touch', 'Source'],
  'Past client': ['Account', 'Offering', 'Owner', 'Last touch', 'Data'],
  Target: ['Account', 'Offering', 'Tier', 'Lock', 'Source', 'Data'],
  Excluded: ['Account', 'Tier', 'Lock', 'Source', 'Data'],
  All: ['Account', 'Lifecycle', 'Offering', 'Tier', 'Owner', 'Last touch', 'Source'],
};
/** Default tab by role: sellers their clients, campaigns/outbound the targets, leadership and managers the open opportunities. */
const defaultTab = (roles: readonly Role[]) =>
  roles.includes('seller') ? 'Current client' : roles.includes('campaigns') ? 'Target' : 'Open opportunity';
const LIFE_TONE: Record<string, string> = { 'Open opportunity': 'primary', Engaged: 'primary', 'Current client': 'success', 'Past client': 'warning', Target: 'neutral', Excluded: 'danger', Lost: 'neutral', Partner: 'neutral', Competitor: 'danger' };
const ago = (iso: string | null) => {
  if (!iso) return 'Never';
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 864e5);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : `${Math.round(d / 30)} months ago`;
};

/** CRM accounts (design/screens/CRM-Accounts.dc.html). Lifecycle updates itself from deals, billing and replies. */
export default async function AccountsPage(props: PageProps<'/crm/accounts'>) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const q = typeof sp.q === 'string' ? sp.q : '';
  const lifecycle = typeof sp.lifecycle === 'string' && VIEWS.includes(sp.lifecycle) ? sp.lifecycle : defaultTab(user.roles);
  const cols = COLS[lifecycle] ?? COLS.All;
  const page = Math.max(1, Number(sp.page ?? 1));
  const db = await createClient();
  let query = db.from('accounts').select('id, name, domain, industry, employees, region, country, lifecycle, tier, source, owner_user_id, revenue_source_kind, updated_at, account_locks(lock_type, held_by, until)', { count: 'exact' })
    .order('source', { ascending: true }).order('name').range((page - 1) * 50, page * 50 - 1);
  if (q) query = query.or(`name.ilike.%${q.replace(/[,()]/g, '')}%,domain.ilike.%${q.replace(/[,()]/g, '')}%`);
  if (lifecycle !== 'All') query = query.eq('lifecycle', lifecycle);
  const [{ data, count }, { data: all }, { data: profiles }] = await Promise.all([
    query, db.from('accounts').select('lifecycle, name'), db.from('profiles').select('user_id, full_name'),
  ]);
  const ids = (data ?? []).map((a) => a.id);
  const [{ data: acts }, { data: ca }, { data: deals }, { data: bill }, { data: verified }] = await Promise.all([
    ids.length ? db.from('activities').select('account_id, kind, direction, occurred_at').in('account_id', ids).order('occurred_at', { ascending: false }) : Promise.resolve({ data: [] as never[] }),
    ids.length ? db.from('campaign_accounts').select('account_id, campaigns(offers(name))').in('account_id', ids) : Promise.resolve({ data: [] as never[] }),
    ids.length ? db.from('deals').select('account_id, owner_user_id, offers(name)').in('account_id', ids) : Promise.resolve({ data: [] as never[] }),
    ids.length ? db.from('billing_records').select('account_id, period').in('account_id', ids).order('period', { ascending: false }) : Promise.resolve({ data: [] as never[] }),
    ids.length ? db.from('people').select('account_id, enriched_at').in('account_id', ids).eq('email_status', 'verified') : Promise.resolve({ data: [] as never[] }),
  ]);
  const counts = (all ?? []).reduce<Record<string, number>>((m, a) => ({ ...m, [a.lifecycle]: (m[a.lifecycle] ?? 0) + 1 }), {});
  const dupes = Object.values((all ?? []).reduce<Record<string, number>>((m, a) => ({ ...m, [a.name.toLowerCase()]: (m[a.name.toLowerCase()] ?? 0) + 1 }), {})).filter((n) => n > 1).length;
  const verifiedPct = Math.round((new Set((verified ?? []).map((v) => v.account_id)).size / Math.max(1, ids.length)) * 100);
  const href = (o: Record<string, string | number>) => `/crm/accounts?${new URLSearchParams({ ...(q ? { q } : {}), lifecycle, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)])) })}`;
  const month = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { month: 'short' });

  return (
    <main style={S.main}>
      <PageTitle title="Accounts" sub={`${(all ?? []).length} accounts · ${verifiedPct}% verified on this page · updates itself from email, calendar, billing, enrichment and site visits`}
        actions={can.operate(user.roles) ? <><Btn href={routes.outboundProspect}>Import</Btn><Btn disabled>{`Merge ${dupes} duplicates`}</Btn><NewAccountButton /></> : null} />
      <form method="get" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: -4 }}>
        <nav aria-label="Account views" style={{ display: 'flex', gap: 4, flexWrap: 'wrap', borderBottom: '1px solid var(--color-border)', flex: '1 1 auto' }}>
          {TABS.map((t) => (
            <Link key={t.key} href={`/crm/accounts?${new URLSearchParams({ ...(q ? { q } : {}), lifecycle: t.key })}`} aria-current={t.key === lifecycle ? 'page' : undefined}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 36, padding: '0 12px', font: '600 13px Inter,sans-serif', borderBottom: t.key === lifecycle ? '2px solid var(--color-primary)' : '2px solid transparent', color: t.key === lifecycle ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)' }}>
              {t.label} <span style={{ fontWeight: 500, color: 'var(--color-text-muted)' }}>{counts[t.key] ?? 0}</span>
              {t.tag && <Pill tone="warning" style={{ fontSize: 11 }}>{t.tag}</Pill>}
            </Link>
          ))}
        </nav>
        <span style={{ display: 'inline-flex', gap: 10, fontSize: 12 }}>
          {MORE.map((v) => (
            <Link key={v} href={`/crm/accounts?${new URLSearchParams({ ...(q ? { q } : {}), lifecycle: v })}`} aria-current={v === lifecycle ? 'page' : undefined} style={{ color: v === lifecycle ? 'var(--color-primary-strong)' : 'var(--color-text-muted)', fontWeight: v === lifecycle ? 600 : 400 }}>
              {v} {v === 'All' ? (all ?? []).length : counts[v] ?? 0}
            </Link>
          ))}
        </span>
        <input type="hidden" name="lifecycle" value={lifecycle} />
        <input className="input" name="q" defaultValue={q} placeholder="Filter by name or domain" style={{ maxWidth: 220, marginLeft: 'auto' }} aria-label="Filter accounts" />
      </form>
      <div className="card" style={{ ...S.card, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{cols.map((h) => <th key={h} style={S.th}>{h === 'Offering' ? 'Offering interest' : h}</th>)}</tr></thead>
          <tbody>
            {(data ?? []).map((a) => {
              const lock = ([] as { lock_type: string; held_by: string | null; until: string | null }[]).concat((a.account_locks ?? []) as never).find((l) => l.lock_type !== 'none' && (!l.until || new Date(l.until) > new Date()));
              const lockText = lock ? (lock.lock_type === 'referral' ? 'Referral in progress' : lock.lock_type === 'partner' ? `Partner-owned to ${new Date(lock.until!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : lock.lock_type === 'client' ? 'Client' : lock.lock_type) : a.lifecycle === 'Excluded' ? 'Anti-ICP' : 'None';
              const offers = [...new Set([
                ...((ca ?? []) as { account_id: string; campaigns: unknown }[]).filter((x) => x.account_id === a.id).map((x) => (x.campaigns as { offers: { name: string } } | null)?.offers?.name),
                ...((deals ?? []) as { account_id: string; offers: unknown }[]).filter((x) => x.account_id === a.id).map((x) => (x.offers as { name: string } | null)?.name),
              ].filter(Boolean))];
              const last = ((acts ?? []) as { account_id: string; kind: string; direction: string | null; occurred_at: string }[]).find((x) => x.account_id === a.id && x.kind !== 'note');
              const lastBill = ((bill ?? []) as { account_id: string; period: string }[]).find((b) => b.account_id === a.id);
              const ver = ((verified ?? []) as { account_id: string; enriched_at: string | null }[]).filter((v) => v.account_id === a.id).map((v) => v.enriched_at).filter(Boolean).sort().pop() ?? null;
              const data2 = a.lifecycle === 'Current client' && lastBill ? { t: `Billing active (${month(lastBill.period)})`, c: 'var(--color-warning)' }
                : a.lifecycle === 'Past client' && lastBill ? { t: `Billing stopped ${month(lastBill.period)}`, c: 'var(--color-warning)' }
                : a.lifecycle === 'Excluded' && (a.employees ?? 0) < 50 ? { t: 'Too small', c: 'var(--color-warning)' }
                : a.revenue_source_kind === 'apollo' ? { t: 'Revenue unconfirmed', c: 'var(--color-warning)' }
                : ver ? { t: `Verified ${ago(ver).toLowerCase()}`, c: 'var(--color-success)' } : { t: 'Not verified', c: 'var(--color-text-muted)' };
              const dealOwner = ((deals ?? []) as { account_id: string; owner_user_id: string | null }[]).find((x) => x.account_id === a.id && x.owner_user_id)?.owner_user_id;
              const ownerId = a.owner_user_id ?? dealOwner ?? null;
              const cell: Record<Col, ReactNode> = {
                Account: <td key="Account" style={S.td}><Link href={accountPath(a.id)} style={{ fontWeight: 600 }}>{a.name}</Link><div style={{ ...S.muted, fontSize: 12 }}>{a.industry} · {a.employees ?? '?'} · {a.country === 'United States' ? 'US' : a.country === 'United Kingdom' ? 'UK' : a.country ?? a.region}</div></td>,
                Lifecycle: <td key="Lifecycle" style={S.td}><Pill tone={LIFE_TONE[a.lifecycle] ?? 'neutral'}>{a.lifecycle}</Pill></td>,
                Offering: <td key="Offering" style={S.td}>{offers.join(', ') || '-'}</td>,
                Tier: <td key="Tier" style={S.td}>{a.tier ?? '-'}</td>,
                Owner: <td key="Owner" style={S.td}>{profiles?.find((p) => p.user_id === ownerId)?.full_name?.split(' ')[0] ?? (lock?.lock_type === 'partner' ? lock.held_by : 'Unassigned')}</td>,
                Lock: <td key="Lock" style={{ ...S.td, fontWeight: lockText === 'None' ? 400 : 600, color: lockText === 'None' ? 'var(--color-text)' : 'var(--color-warning)' }}>{lockText}</td>,
                'Last touch': <td key="Last touch" style={S.td}>{last ? `${last.kind === 'meeting' ? 'Meeting' : last.kind === 'email' ? 'Email' : last.kind.charAt(0).toUpperCase() + last.kind.slice(1)} ${ago(last.occurred_at).toLowerCase()}` : 'Never'}</td>,
                Source: <td key="Source" style={S.td}>{a.source === 'seed' ? 'Import' : a.source}</td>,
                Data: <td key="Data" style={{ ...S.td, color: data2.c }}>{data2.t}</td>,
              };
              return <tr key={a.id}>{cols.map((c) => cell[c])}</tr>;
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', gap: 12, ...S.muted }}>
        {count ?? 0} in this view · page {page}
        {page > 1 && <Link href={href({ page: page - 1 })}>Previous</Link>}
        {(count ?? 0) > page * 50 && <Link href={href({ page: page + 1 })}>Next</Link>}
      </div>
      <p style={{ ...S.muted, margin: 0 }}>Lifecycle changes on its own: a won deal makes a Current client; billing stopping makes a Past client; an interested reply or meeting makes Engaged. Demo data, synthetic.</p>
    </main>
  );
}
