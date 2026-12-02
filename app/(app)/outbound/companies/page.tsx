import { ErrorState } from '@/components/outbound/ws/bits';
import { CompaniesScreen } from '@/components/outbound/ws/CompaniesScreen';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { COMPANY_FILTERS, parseFilters } from '@/lib/outbound/workspace/filters';
import { attempt, loadCompanies, loadLists } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'Companies · Outbound · GTM Engine' };

const TABS = ['overview', 'people', 'research', 'activity'] as const;

/** `?open=<id>&tab=research` opens the company drawer, so other screens can link to a fact. */
export default async function CompaniesPage(props: PageProps<'/outbound/companies'>) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const filters = parseFilters(sp, COMPANY_FILTERS);
  const r = await attempt(() => Promise.all([loadCompanies(filters), loadLists()]));
  if (!r.ok) return <ErrorState message={r.error} />;
  const open = typeof sp.open === 'string' ? { id: sp.open, name: r.data[0].find((c) => c.id === sp.open)?.name, tab: TABS.find((t) => t === sp.tab) } : null;
  return <CompaniesScreen key={open?.id ?? 'none'} rows={r.data[0]} lists={r.data[1]} filters={filters} canOperate={can.operate(user.roles)} open={open} />;
}
