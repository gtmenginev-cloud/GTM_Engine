import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { Shell } from '@/components/shell/Shell';
import { requireUser } from '@/lib/auth/session';
import { can, homeForRoles } from '@/lib/auth/roles';
import { createClient } from '@/lib/db/server';
import { getMonthlySpend } from '@/lib/budget/summary';
import { emailChatAllowed } from '@/lib/mail/inbox-query';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const home = homeForRoles(user.roles);
  if (!home) redirect('/no-access');

  const supabase = await createClient();
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const [state, offers, inbox, brain, sent] = await Promise.all([
    supabase.from('system_state').select('kill_switch').maybeSingle(),
    supabase.from('offers').select('id, name').eq('active', true).order('code'),
    supabase.from('approvals').select('id', { count: 'exact', head: true }).eq('state', 'pending').eq('approver_user_id', user.id),
    supabase.from('proof_items').select('id', { count: 'exact', head: true }).in('status', ['stale', 'conflicted']),
    supabase.from('touches').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('sent_at', startOfDay.toISOString()),
  ]);
  const credits = can.seeCosts(user.roles) ? await getMonthlySpend() : null;

  return (
    <Shell
      user={{ fullName: user.fullName, email: user.email, roles: user.roles }}
      home={home}
      offers={offers.data ?? []}
      killSwitch={Boolean(state.data?.kill_switch)}
      sentToday={sent.count ?? 0}
      counts={{ inbox: inbox.count ?? 0, brainAlerts: brain.count ?? 0 }}
      credits={credits}
      emailChat={can.operate(user.roles) && emailChatAllowed(process.env, user.email)}
    >
      {children}
    </Shell>
  );
}
