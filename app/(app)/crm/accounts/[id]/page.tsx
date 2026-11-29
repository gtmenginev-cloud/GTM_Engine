import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfidenceIndicator } from '@/components/ConfidenceIndicator';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Tabs } from '@/components/Tabs';
import { Tag } from '@/components/Tag';
import { AccountActions, DealPanel } from '@/components/crm/AccountActions';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { activeLocks, lockReason } from '@/lib/research/stage0';
import { campaignPath, inboxItemPath, routes } from '@/lib/routes';

const TABS = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'people', label: 'People and committee' },
  { key: 'signals', label: 'Signals' },
  { key: 'research', label: 'Research' },
  { key: 'campaigns', label: 'Campaigns and gates' },
];

export default async function AccountPage(props: PageProps<'/crm/accounts/[id]'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const tab = typeof sp.tab === 'string' && TABS.some((t) => t.key === sp.tab) ? sp.tab : 'timeline';
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requireUser();
  const db = await createClient();
  const { data: a } = await db.from('accounts').select('*').eq('id', id).maybeSingle();
  if (!a) notFound();
  const [{ data: locks }, { data: acts }, { data: people }, { data: signals }, { data: answers }, { data: deals }, { data: ca }, { data: offers }, { data: owner }, { data: drafts }, { data: billing }, { data: parent }] = await Promise.all([
    db.from('account_locks').select('lock_type, held_by, until').eq('account_id', id),
    db.from('activities').select('id, kind, direction, summary, occurred_at, author').eq('account_id', id).order('occurred_at', { ascending: false }).limit(50),
    db.from('people').select('id, full_name, title, committee_role, email, email_status, status').eq('account_id', id),
    db.from('signals').select('id, kind, summary, source_url, detected_at, status').eq('account_id', id).order('detected_at', { ascending: false }),
    db.from('research_answers').select('question_key, value, quote, source_url, confidence, author, overridden_by, retrieved_at, campaign_id').eq('account_id', id),
    db.from('deals').select('id, name, stage, value_usd, source, bantt, next_step, health, offer_id').eq('account_id', id),
    db.from('campaign_accounts').select('campaign_id, status, stop_reason, campaigns(name)').eq('account_id', id),
    db.from('offers').select('id, name'),
    a.owner_user_id ? db.from('profiles').select('full_name').eq('user_id', a.owner_user_id).maybeSingle() : Promise.resolve({ data: null }),
    db.from('artifacts').select('id, status, cohort, created_at').eq('account_id', id).order('created_at', { ascending: false }).limit(5),
    db.from('billing_records').select('period, amount').eq('account_id', id).order('period', { ascending: false }).limit(1),
    a.parent_account_id ? db.from('accounts').select('id, name').eq('id', a.parent_account_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const lock = activeLocks((locks ?? []).map((l) => ({ lockType: l.lock_type, heldBy: l.held_by, until: l.until, viaFamily: false })))[0];
  const liveSignal = (signals ?? []).find((s) => Date.now() - new Date(s.detected_at).getTime() < 60 * 864e5);
  const lastTouch = (acts ?? []).find((x) => x.kind !== 'note');
  const openDeal = (deals ?? []).find((d) => !['Won', 'Lost'].includes(d.stage));
  const writer = can.operate(user.roles) || user.roles.includes('seller');
  const { data: gates } = ca?.length ? await db.from('gate_results').select('campaign_id, gate, result, reason, run_at').eq('account_id', id).order('run_at', { ascending: false }) : { data: [] as never[] };

  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="crumbs"><Link href={routes.crmAccounts}>CRM</Link> › <Link href={routes.crmAccounts}>Accounts</Link> › {a.name}</div>
      <PageHeader
        title={a.name}
        subtitle={`${a.domain} · ${a.industry ?? 'industry unknown'} · ${a.employees ?? '?'} people · ${a.region ?? a.country ?? ''}${a.revenue_usd ? ` · revenue $${Math.round(a.revenue_usd / 1e6)}M (${a.revenue_source_kind === 'public' ? 'public source' : 'Apollo estimate'})` : ''}${parent ? ` · subsidiary of ${parent.name}` : ''}${a.is_synthetic ? ' · synthetic' : ''}`}
        actions={writer ? <AccountActions accountId={id} /> : null}
      />
      <div className="row">
        <Tag tone="primary">{a.lifecycle}</Tag>
        {a.tier && <Tag tone="neutral">Tier {a.tier}</Tag>}
        <Tag tone="muted">Owner: {owner?.full_name ?? 'unassigned'}</Tag>
        {lock ? <StatusBadge status="blocked" label={`Lock: ${lockReason(lock)}, cold outbound paused`} /> : <Tag tone="success">No lock</Tag>}
        {billing?.[0] && <Tag tone="muted">Last billed {new Date(billing[0].period).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</Tag>}
      </div>
      <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="stack" style={{ flex: '999 1 520px', gap: 16, minWidth: 0 }}>
          <SectionCard title="Brief" subtitle="Assembled from signals, the timeline and deals. Nothing typed by hand.">
            <dl className="kv" style={{ marginTop: 10 }}>
              <dt>Why now</dt><dd>{liveSignal ? <>{liveSignal.summary} ({Math.floor((Date.now() - new Date(liveSignal.detected_at).getTime()) / 864e5)} days ago){liveSignal.source_url && <> · <a href={liveSignal.source_url} target="_blank" rel="noopener noreferrer">source</a></>}</> : 'No live signal under 60 days'}</dd>
              <dt>Last touch</dt><dd>{lastTouch ? `${lastTouch.summary} (${new Date(lastTouch.occurred_at).toLocaleDateString()})` : 'None'}</dd>
              <dt>Next step</dt><dd>{openDeal?.next_step ?? (drafts?.find((d) => d.status === 'pending_approval') ? <Link href={inboxItemPath(drafts.find((d) => d.status === 'pending_approval')!.id)}>Draft waiting in the Inbox</Link> : 'None set')}</dd>
            </dl>
          </SectionCard>
          <Tabs tabs={TABS} active={tab} base={`/crm/accounts/${id}`} />
          {tab === 'timeline' && (
            <div className="card">
              <ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {(acts ?? []).map((x) => (
                  <li key={x.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--color-divider)', fontSize: 13 }}>
                    <span className="muted-sm">{new Date(x.occurred_at).toLocaleString()} · {x.kind}{x.direction ? ` ${x.direction}` : ''}{x.author?.startsWith('claude') ? ' · via Claude' : ''}</span>
                    <div>{x.summary}</div>
                  </li>
                ))}
                {!acts?.length && <li className="muted">No activity yet.</li>}
              </ol>
            </div>
          )}
          {tab === 'people' && (
            <div className="card table-wrap" style={{ padding: 0 }}>
              <table className="table">
                <thead><tr><th scope="col">Name</th><th scope="col">Title</th><th scope="col">Committee role</th><th scope="col">Email</th><th scope="col">Status</th></tr></thead>
                <tbody>{(people ?? []).map((p) => <tr key={p.id}><td>{p.full_name}</td><td>{p.title}</td><td>{p.committee_role?.replace('_', ' ') ?? '-'}</td><td>{p.email ?? '-'} <span className="muted-sm">{p.email_status}</span></td><td><StatusBadge status={p.status} /></td></tr>)}</tbody>
              </table>
            </div>
          )}
          {tab === 'signals' && (
            <div className="card">
              <ul style={{ paddingLeft: 18, margin: 0, fontSize: 13, lineHeight: '22px' }}>
                {(signals ?? []).map((s) => <li key={s.id}><StatusBadge status={s.status} /> {s.kind.replace('_', ' ')} · {s.summary} · {new Date(s.detected_at).toLocaleDateString()} {s.source_url && <a href={s.source_url} target="_blank" rel="noopener noreferrer">source</a>}</li>)}
                {!signals?.length && <li className="muted">No signals.</li>}
              </ul>
            </div>
          )}
          {tab === 'research' && (
            <div className="card table-wrap" style={{ padding: 0 }}>
              <table className="table">
                <thead><tr><th scope="col">Question</th><th scope="col">Answer</th><th scope="col">Quote and source</th><th scope="col">Confidence</th><th scope="col">By</th></tr></thead>
                <tbody>
                  {(answers ?? []).map((r) => (
                    <tr key={r.question_key + r.campaign_id}>
                      <td>{r.question_key.replace(/_/g, ' ')}</td><td style={{ fontWeight: 600 }}>{r.value}</td>
                      <td>{r.quote && <div className="muted-sm">“{r.quote}”</div>}{r.source_url?.startsWith('http') && <a href={r.source_url} target="_blank" rel="noopener noreferrer">{new URL(r.source_url).hostname}</a>}</td>
                      <td><ConfidenceIndicator value={r.confidence} /></td><td>{r.overridden_by ? 'Person (override)' : r.author === 'claude' ? 'Claude' : 'Agent'}</td>
                    </tr>
                  ))}
                  {!answers?.length && <tr><td colSpan={5} className="muted">Not researched yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
          {tab === 'campaigns' && (
            <div className="card">
              {(ca ?? []).map((c) => {
                const latest = (gates ?? []).filter((g) => g.campaign_id === c.campaign_id);
                const run = latest[0]?.run_at;
                return (
                  <div key={c.campaign_id} style={{ marginBottom: 12 }}>
                    <Link href={campaignPath(c.campaign_id)} style={{ fontWeight: 600 }}>{(c.campaigns as unknown as { name: string }).name}</Link> <StatusBadge status={c.status} /> {c.stop_reason && <span className="muted-sm">{c.stop_reason}</span>}
                    <ul style={{ paddingLeft: 18, fontSize: 13 }}>{latest.filter((g) => g.run_at === run).sort((x, y) => x.gate - y.gate).map((g) => <li key={g.gate}>Gate {g.gate}: <StatusBadge status={g.result} /> {g.reason}</li>)}</ul>
                  </div>
                );
              })}
              {!ca?.length && <p className="muted">Not in a campaign.</p>}
            </div>
          )}
        </div>
        <aside style={{ flex: '1 1 300px' }}>
          <DealPanel accountId={id} deals={(deals ?? []).map((d) => ({ ...d, bantt: d.bantt as Record<string, string>, offerName: offers?.find((o) => o.id === d.offer_id)?.name ?? null }))} offers={offers ?? []} canEdit={writer} campaignId={(ca ?? []).find((c) => c.status === 'contacted')?.campaign_id ?? null} />
        </aside>
      </div>
    </main>
  );
}
