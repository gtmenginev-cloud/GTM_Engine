import { ErrorState } from '@/components/outbound/ws/bits';
import { ListsScreen } from '@/components/outbound/ws/ListsScreen';
import { requireUser } from '@/lib/auth/session';
import { attempt, loadLists } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'Lists · Outbound · GTM Engine' };

export default async function ListsPage() {
  await requireUser();
  const r = await attempt(loadLists);
  return r.ok ? <ListsScreen lists={r.data} /> : <ErrorState message={r.error} />;
}
