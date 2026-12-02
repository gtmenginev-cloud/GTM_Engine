import { ErrorState } from '@/components/outbound/ws/bits';
import { ListDetail } from '@/components/outbound/ws/ListsScreen';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { attempt, loadListMembers, loadLists, loadSequences } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'List · Outbound · GTM Engine' };

/** A list made in this browser is unknown here; the client component finds it in mock state. */
export default async function ListPage(props: PageProps<'/outbound/lists/[listId]'>) {
  const user = await requireUser();
  const { listId } = await props.params;
  const r = await attempt(async () => {
    const [lists, sequences] = await Promise.all([loadLists(), loadSequences()]);
    const list = lists.find((l) => l.id === listId) ?? null;
    return { lists, list, sequences, members: list ? await loadListMembers(list) : { people: [], companies: [] } };
  });
  if (!r.ok) return <ErrorState message={r.error} />;
  const { lists, list, sequences, members } = r.data;
  return <ListDetail id={listId} list={list} {...members} lists={lists} sequences={sequences.map(({ id, name }) => ({ id, name }))} canOperate={can.operate(user.roles)} />;
}
