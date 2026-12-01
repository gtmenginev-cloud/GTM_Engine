import { Btn, PageTitle, S } from '@/components/design';
import { DealBoard, type BoardDeal } from '@/components/crm/DealBoard';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { routes } from '@/lib/routes';

export const metadata = { title: 'Deals · GTM Engine' };
const STAGES = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation'];
const B = ['budget', 'authority', 'need', 'timeline', 'technical'];
const k$ = (n: number) => `$${Math.round(n / 1000)}k`;

/** Deals kanban (design/screens/CRM-Pipeline.dc.html), now draggable. Sellers see only their own deals (RLS). */
export default async function DealsPage() {
  const user = await requireUser();
  const db = await createClient();
  const [{ data: deals }, { data: profiles }] = await Promise.all([
    db.from('deals').select('id, name, stage, value_usd, source, health, next_step, bantt, owner_user_id, account_id, accounts(name), offers(name)').in('stage', STAGES).order('value_usd', { ascending: false }),
    db.from('profiles').select('user_id, full_name'),
  ]);
  const open = deals ?? [];
  const known = (b: Record<string, string> | null) => B.filter((k) => (b?.[k] ?? '').trim() && !/not yet/i.test(b?.[k] ?? '')).length;
  const board: BoardDeal[] = open.map((d) => ({
    id: d.id,
    accountId: d.account_id,
    accountName: (d.accounts as unknown as { name: string } | null)?.name ?? d.name,
    stage: d.stage,
    valueUsd: d.value_usd == null ? null : Number(d.value_usd),
    source: d.source,
    offerName: (d.offers as unknown as { name: string } | null)?.name ?? null,
    ownerName: profiles?.find((p) => p.user_id === d.owner_user_id)?.full_name?.split(' ')[0] ?? null,
    health: d.health,
    nextStep: d.next_step,
    banttKnown: known(d.bantt as Record<string, string> | null),
  }));
  const canEdit = can.operate(user.roles) || user.roles.includes('seller');
  return (
    <main style={{ ...S.main, maxWidth: 'none' }}>
      <PageTitle title="Deals" sub={`${open.length} open · ${k$(open.reduce((s, d) => s + Number(d.value_usd ?? 0), 0))} · drag a card to change its stage · BANTT must be complete to leave Discovery`} actions={<Btn href={routes.crmAccounts} kind="primary">New deal</Btn>} />
      <DealBoard deals={board} canEdit={canEdit} />
    </main>
  );
}
