import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { accountPath } from '@/lib/routes';

export const metadata = { title: 'Deals · GTM Engine' };
const STAGES = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation', 'Won', 'Lost'];

/** Deals kanban (basic). Sellers see only their own deals (RLS). Stage changes happen on the account record (BANTT check). */
export default async function DealsPage() {
  await requireUser();
  const db = await createClient();
  const { data: deals } = await db.from('deals').select('id, name, stage, value_usd, source, health, account_id, accounts(name)').order('value_usd', { ascending: false });
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Deals" subtitle="BANTT is required to leave Discovery. Change a stage on the account record." />
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', alignItems: 'flex-start' }}>
        {STAGES.map((s) => {
          const ds = (deals ?? []).filter((d) => d.stage === s);
          return (
            <section key={s} aria-label={s} style={{ flex: '0 0 220px', background: 'var(--color-surface-muted)', borderRadius: 8, padding: 10 }}>
              <h2 className="section-title" style={{ fontSize: 14 }}>{s} · {ds.length}</h2>
              <div className="muted-sm">${Math.round(ds.reduce((x, d) => x + Number(d.value_usd ?? 0), 0) / 1000)}k</div>
              {ds.map((d) => (
                <Link key={d.id} href={accountPath(d.account_id)} className="card" style={{ display: 'block', marginTop: 8, padding: 10 }}>
                  <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--color-heading)' }}>{(d.accounts as unknown as { name: string }).name}</div>
                  <div className="muted-sm">{d.name}</div>
                  <div className="muted-sm">{d.value_usd ? `$${Math.round(Number(d.value_usd) / 1000)}k` : ''} · {d.source}{d.health ? ` · ${d.health.replace('_', ' ')}` : ''}</div>
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </main>
  );
}
