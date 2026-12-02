import { ErrorState } from '@/components/outbound/ws/bits';
import { PeopleScreen } from '@/components/outbound/ws/PeopleScreen';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { parseFilters, PEOPLE_FILTERS } from '@/lib/outbound/workspace/filters';
import { attempt, loadLists, loadPeople, loadSequences } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'People · Outbound · GTM Engine' };

export default async function PeoplePage(props: PageProps<'/outbound/people'>) {
  const user = await requireUser();
  const filters = parseFilters(await props.searchParams, PEOPLE_FILTERS);
  const r = await attempt(() => Promise.all([loadPeople(filters), loadLists(), loadSequences()]));
  if (!r.ok) return <ErrorState message={r.error} />;
  const [people, lists, sequences] = r.data;
  return <PeopleScreen {...people} filters={filters} lists={lists} sequences={sequences.map(({ id, name }) => ({ id, name }))} canOperate={can.operate(user.roles)} />;
}
