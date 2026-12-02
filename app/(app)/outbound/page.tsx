import { ErrorState } from '@/components/outbound/ws/bits';
import { HomeScreen } from '@/components/outbound/ws/HomeScreen';
import { requireUser } from '@/lib/auth/session';
import { readKillSwitch } from '@/lib/outbound/workspace/kill-switch';
import { attempt, loadHome } from '@/lib/outbound/workspace/loaders';

export const metadata = { title: 'Outbound · GTM Engine' };

export default async function OutboundHomePage() {
  await requireUser();
  const on = await readKillSwitch();
  const r = await attempt(() => loadHome(on));
  return r.ok ? <HomeScreen data={r.data} /> : <ErrorState message={r.error} />;
}
