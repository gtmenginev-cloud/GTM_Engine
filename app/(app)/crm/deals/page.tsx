import Link from 'next/link';
import { Btn, PageTitle, Pill, S } from '@/components/design';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath, routes } from '@/lib/routes';

export const metadata = { title: 'Deals · GTM Engine' };
const STAGES = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation'];
const B = ['budget', 'authority', 'need', 'timeline', 'technical'];
const k$ = (n: number) => `$${Math.round(n / 1000)}k`;

/** Deals kanban (design/screens/CRM-Pipeline.dc.html). Sellers see only their own deals (RLS). */
export default async function DealsPage() {
  await requireUser();
  const db = await createClient();
  const [{ data: deals }, { data: profiles }] = await Promise.all([
    db.from('deals').select('id, name, stage, value_usd, source, health, next_step, bantt, owner_user_id, account_id, accounts(name), offers(name)').in('stage', STAGES).order('value_usd', { ascending: false }),
    db.from('profiles').select('user_id, full_name'),
  ]);
  const open = deals ?? [];
  const status = (d: (typeof open)[number]): [string, string] => {
    const missing = B.filter((k) => !((d.bantt as Record<string, string>)?.[k] ?? '').trim() || /not yet/i.test((d.bantt as Record<string, string>)?.[k] ?? ''));
    if (STAGES.indexOf(d.stage) >= 1 && missing.length) return [`BANTT: ${missing.join(', ')} missing`, '#b92525'];
    if (d.health === 'stalled') return ['Quiet, no reply in 2 weeks', '#b92525'];
    if (d.health === 'at_risk') return [d.next_step ? `At risk: ${d.next_step}` : 'At risk', '#b92525'];
    return [d.next_step ?? 'Active', '#156b42'];
  };
  return (
    <main style={{ ...S.main, maxWidth: 'none' }}>
      <PageTitle title="Deals" sub={`${open.length} open · ${k$(open.reduce((s, d) => s + Number(d.value_usd ?? 0), 0))} · BANTT must be complete to leave Discovery`} actions={<Btn href={routes.crmAccounts} kind="primary">New deal</Btn>} />
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', alignItems: 'flex-start', paddingBottom: 8 }}>
        {STAGES.map((s) => {
          const ds = open.filter((d) => d.stage === s);
          return (
            <section key={s} aria-label={s} style={{ flex: '0 0 230px', background: '#f4f5f8', borderRadius: 8, padding: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600, color: '#1a1f36', padding: '2px 0 8px' }}><span>{s}</span><span style={{ color: '#68737d' }}>{k$(ds.reduce((x, d) => x + Number(d.value_usd ?? 0), 0))}</span></div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {ds.map((d) => {
                  const [txt, color] = status(d);
                  return (
                    <Link key={d.id} href={accountPath(d.account_id)} className="card" style={{ ...S.card, display: 'block', padding: 10, color: '#3c4257' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}><strong style={{ color: '#1a1f36' }}>{(d.accounts as unknown as { name: string }).name}</strong><strong style={{ color: '#1a1f36' }}>{d.value_usd ? k$(Number(d.value_usd)) : ''}</strong></div>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', margin: '6px 0' }}>
                        {(d.offers as unknown as { name: string } | null)?.name && <Pill style={{ fontSize: 11 }}>{(d.offers as unknown as { name: string }).name}</Pill>}
                        {d.source && <Pill tone="neutral" style={{ fontSize: 11 }}>{d.source.charAt(0).toUpperCase() + d.source.slice(1)}</Pill>}
                      </div>
                      <div style={{ fontSize: 12, fontWeight: 600, color }}>{txt}</div>
                      <div style={{ fontSize: 12, color: '#68737d', marginTop: 4 }}>{profiles?.find((p) => p.user_id === d.owner_user_id)?.full_name?.split(' ')[0] ?? ''}</div>
                    </Link>
                  );
                })}
                {!ds.length && <div style={{ fontSize: 12, color: '#68737d', padding: 6 }}>No deals</div>}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
