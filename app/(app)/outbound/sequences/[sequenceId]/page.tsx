import Link from 'next/link';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/outbound/ws/bits';
import { SequenceDetail } from '@/components/outbound/ws/SequencesScreen';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { attempt, loadSequence } from '@/lib/outbound/workspace/loaders';
import { routes } from '@/lib/routes';

export const metadata = { title: 'Sequence · Outbound · GTM Engine' };

export default async function SequencePage(props: PageProps<'/outbound/sequences/[sequenceId]'>) {
  const user = await requireUser();
  const { sequenceId } = await props.params;
  const r = await attempt(() => loadSequence(sequenceId));
  if (!r.ok) return <ErrorState message={r.error} />;
  if (!r.data) return <EmptyState title="Sequence not found"><Link href={routes.outboundSequences}>All sequences</Link></EmptyState>;
  return <SequenceDetail data={r.data} canOperate={can.operate(user.roles)} />;
}
