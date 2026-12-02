import { AnalyticsScreen } from '@/components/outbound/ws/AnalyticsScreen';
import { ErrorState } from '@/components/outbound/ws/bits';
import { requireUser } from '@/lib/auth/session';
import { attempt, loadAnalytics } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'Analytics · Outbound · GTM Engine' };

export default async function AnalyticsPage(props: PageProps<'/outbound/analytics'>) {
  await requireUser();
  const sp = await props.searchParams;
  const range = sp.range === '30' ? 30 : 90;
  const sequenceId = typeof sp.sequence === 'string' ? sp.sequence : null;
  const r = await attempt(() => loadAnalytics(range, sequenceId));
  return r.ok ? <AnalyticsScreen data={r.data} range={range} sequenceId={sequenceId} /> : <ErrorState message={r.error} />;
}
