import { ErrorState } from '@/components/outbound/ws/bits';
import { RepliesScreen } from '@/components/outbound/ws/RepliesScreen';
import { requireUser } from '@/lib/auth/session';
import { attempt, loadReplies } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'Replies · Outbound · GTM Engine' };

export default async function RepliesPage(props: PageProps<'/outbound/replies'>) {
  await requireUser();
  const { thread } = await props.searchParams;
  const r = await attempt(loadReplies);
  return r.ok ? <RepliesScreen {...r.data} initial={typeof thread === 'string' ? thread : null} /> : <ErrorState message={r.error} />;
}
