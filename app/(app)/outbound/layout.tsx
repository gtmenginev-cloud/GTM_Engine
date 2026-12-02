import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { OutboundFrame } from '@/components/outbound/ws/OutboundHeader';
import { THEME_COOKIE } from '@/components/outbound/ws/theme';
import '@/components/outbound/ws/workspace.css';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { apolloMode } from '@/lib/providers/apollo';

/** Shared frame of every Outbound screen. The kill switch is the platform's real one (`system_state.kill_switch`). */
export default async function OutboundLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const db = await createClient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [jar, state, sent] = await Promise.all([
    cookies(),
    db.from('system_state').select('kill_switch').maybeSingle(),
    db.from('touches').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', startOfDay.toISOString()),
  ]);
  let mode: 'mock' | 'live' | 'error' = 'error';
  try {
    mode = apolloMode();
  } catch { /* the screens show the message */ }
  return (
    <OutboundFrame theme={jar.get(THEME_COOKIE)?.value === 'dark' ? 'dark' : 'light'} mode={mode} killSwitch={Boolean(state.data?.kill_switch)} canTurnOff={can.turnKillSwitchOff(user.roles)} sentToday={sent.count ?? 0}>
      {children}
    </OutboundFrame>
  );
}
