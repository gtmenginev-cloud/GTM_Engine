import { ApprovalsScreen } from '@/components/outbound/ws/ApprovalsScreen';
import { ErrorState } from '@/components/outbound/ws/bits';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { readKillSwitch } from '@/lib/outbound/workspace/kill-switch';
import { attempt, loadApprovals } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'Approvals · Outbound · GTM Engine' };

export default async function ApprovalsPage(props: PageProps<'/outbound/approvals'>) {
  const user = await requireUser();
  const { draft } = await props.searchParams;
  const on = await readKillSwitch();
  const r = await attempt(() => loadApprovals(on));
  const initial = typeof draft === 'string' ? draft : null;
  return r.ok ? <ApprovalsScreen key={initial} drafts={r.data} canOperate={can.operate(user.roles)} initial={initial} /> : <ErrorState message={r.error} />;
}
