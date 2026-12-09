import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ConfidenceIndicator } from '@/components/ConfidenceIndicator';
import { StatusBadge } from '@/components/StatusBadge';
import { Pill, S } from '@/components/design';
import { AccountActions, DealPanel } from '@/components/crm/AccountActions';
import { ResearchBriefCard } from '@/components/ResearchBrief';
import { BRIEF_KEY_SET } from '@/lib/integrations/n8n/constants';
import { briefFromAnswers } from '@/lib/integrations/n8n/brief-view';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { activeLocks, lockReason } from '@/lib/research/stage0';
import { campaignPath, inboxItemPath, routes } from '@/lib/routes';

const TABS = [
  { key: 'timeline', label: 'Timeline' },
  { key: 'people', label: 'People and committee' },
  { key: 'signals', label: 'Signals' },
  { key: 'warm', label: 'Warm paths' },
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
  const [{ data: locks }, { data: acts }, { data: people }, { data: signals }, { data: answers }, { data: deals }, { data: ca }, { data: offers }, { data: profiles }, { data: drafts }, { data: billing }, { data: parent }] = await Promise.all([
    db.from('account_locks').select('lock_type, held_by, until').eq('account_id', id),
    db.from('activities').select('id, kind, direction, summary, occurred_at, author, source_ref').eq('account_id', id).order('occurred_at', { ascending: false }).limit(50),
    db.from('people').select('id, full_name, title, committee_role, email, email_status, status').eq('account_id', id),
    db.from('signals').select('id, kind, summary, source_url, detected_at, status').eq('account_id', id).order('detected_at', { ascending: false }),
    db.from('research_answers').select('question_key, value, quote, source_url, confidence, author, overridden_by, retrieved_at, campaign_id').eq('account_id', id),
    db.from('deals').select('id, name, stage, value_usd, source, bantt, next_step, health, offer_id, owner_user_id').eq('account_id', id),
    db.from('campaign_accounts').select('campaign_id, status, stop_reason, campaigns(name)').eq('account_id', id),
    db.from('offers').select('id, name'),
    db.from('profiles').select('user_id, full_name'),
    db.from('artifacts').select('id, status, cohort, created_at').eq('account_id', id).order('created_at', { ascending: false }).limit(5),
    db.from('billing_records').select('period, amount').eq('account_id', id).order('period', { ascending: false }).limit(1),
    a.parent_account_id ? db.from('accounts').select('id, name').eq('id', a.parent_account_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const researchBrief = briefFromAnswers(answers ?? []);
  const tableAnswers = (answers ?? []).filter((r) => !BRIEF_KEY_SET.has(r.question_key));
  const lock = activeLocks((locks ?? []).map((l) => ({ lockType: l.lock_type, heldBy: l.held_by, until: l.until, viaFamily: false })))[0];
  const liveSignal = (signals ?? []).find((s) => Date.now() - new Date(s.detected_at).getTime() < 60 * 864e5);
  const lastTouch = (acts ?? []).find((x) => x.kind !== 'note');
  const openDeal = (deals ?? []).find((d) => !['Won', 'Lost'].includes(d.stage));
  const writer = can.operate(user.roles) || user.roles.includes('seller');
  const { data: gates } = ca?.length ? await db.from('gate_results').select('campaign_id, gate, result, reason, run_at').eq('account_id', id).order('run_at', { ascending: false }) : { data: [] as never[] };

  const offerNames = [...new Set([...((ca ?? []) as { campaigns: unknown }[]).map(() => null), ...(deals ?? []).map((d) => offers?.find((o) => o.id === d.offer_id)?.name)].filter(Boolean))];
  const LIFE: Record<string, string> = { 'Open opportunity': 'primary', Engaged: 'primary', 'Current client': 'success', 'Past client': 'warning', Target: 'neutral', Excluded: 'danger' };
  const fmtWhen = (iso: string) => { const d = new Date(iso); const today = new Date(); return d.toDateString() === today.toDateString() ? `Today ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  const DOT: Record<string, string> = { meeting: 'var(--color-source-referral)', email: 'var(--color-primary)', referral: 'var(--color-source-inbound)', note: 'var(--color-source-inbound)', visit: '#06b6d4', call: 'var(--color-primary)', chat: '#06b6d4', post: 'var(--color-source-partner)' };

  return (
    <main style={{ ...S.main, gap: 16 }}>
      <div><Link href={routes.crmAccounts} style={{ fontSize: 13 }}>CRM / Accounts</Link></div>
      <div style={{ marginTop: -8 }}>
        <h1 style={{ ...S.h1, margin: '0 0 4px' }}>{a.name}</h1>
        <p style={{ ...S.muted, margin: 0, fontSize: 14 }}>{a.domain} · {a.industry ?? 'industry unknown'} · {a.employees ?? '?'} people · {a.region ?? a.country ?? ''}{a.revenue_usd ? ` · revenue $${Math.round(a.revenue_usd / 1e6)}M (${a.revenue_source_kind === 'public' ? 'public source' : 'Apollo estimate'})` : ''}{parent ? ` · subsidiary of ${parent.name}` : ''}</p>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          <Pill tone={LIFE[a.lifecycle] ?? 'neutral'}>{a.lifecycle}</Pill>
          {offerNames.map((o) => <Pill key={o} tone="neutral">{o}</Pill>)}
          {a.tier && <Pill tone="neutral">Tier {a.tier}</Pill>}
          <Pill tone="neutral">Owner: {profiles?.find((p) => p.user_id === (a.owner_user_id ?? openDeal?.owner_user_id))?.full_name?.split(' ')[0] ?? 'unassigned'}</Pill>
          {lock ? <Pill tone="warning">Lock: {lockReason(lock).toLowerCase()}, cold outbound paused</Pill> : null}
          {billing?.[0] && <Pill tone="neutral">Last billed {new Date(billing[0].period).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</Pill>}
        </div>
        {writer && <div style={{ display: 'flex', gap: 8, marginTop: 12 }}><AccountActions accountId={id} /></div>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', flex: '999 1 520px', gap: 16, minWidth: 0 }}>
          <section aria-label="Brief" style={{ border: '1px solid var(--color-primary-border)', background: 'var(--color-row-selected)', borderRadius: 8, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <h2 style={{ ...S.h2, fontSize: 16 }}>Brief</h2>
              <span style={{ ...S.muted, fontSize: 12 }}>assembled from email, calendar, signals and research</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 16, marginTop: 10, fontSize: 13, lineHeight: '20px' }}>
              <div><strong style={{ color: 'var(--color-heading)' }}>Why now</strong><div>{liveSignal ? <>{liveSignal.summary} {Math.floor((Date.now() - new Date(liveSignal.detected_at).getTime()) / 864e5)} days ago{liveSignal.source_url && <> · <a href={liveSignal.source_url} target="_blank" rel="noopener noreferrer">source</a></>}</> : 'No live signal under 60 days.'}</div></div>
              <div><strong style={{ color: 'var(--color-heading)' }}>Last touch</strong><div>{lastTouch ? `${lastTouch.summary} (${fmtWhen(lastTouch.occurred_at)}).` : 'None yet.'}</div></div>
              <div><strong style={{ color: 'var(--color-heading)' }}>Next step</strong><div>{openDeal?.next_step ?? (drafts?.find((d) => d.status === 'pending_approval') ? <Link href={inboxItemPath(drafts.find((d) => d.status === 'pending_approval')!.id)}>Draft waiting in the Inbox</Link> : 'None set.')}</div></div>
            </div>
            {researchBrief && <p style={{ margin: '10px 0 0', fontSize: 13 }}><Link href={`/crm/accounts/${id}?tab=research`}>Research brief</Link> <span style={S.muted}>by {researchBrief.model ?? 'model not reported'}</span></p>}
          </section>
          <nav aria-label="Account sections" style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap' }}>
            {TABS.map((t) => (
              <Link key={t.key} href={`/crm/accounts/${id}?tab=${t.key}`} aria-current={t.key === tab ? 'page' : undefined} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', borderBottom: `2px solid ${t.key === tab ? 'var(--color-primary)' : 'transparent'}`, color: t.key === tab ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)', font: '600 14px Inter,sans-serif', marginBottom: -1 }}>{t.key === 'people' ? `People · ${people?.length ?? 0}` : t.label}</Link>
            ))}
          </nav>
          {tab === 'timeline' && (
            <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 22 }}>
              {(acts ?? []).map((x) => (
                <li key={x.id} style={{ display: 'grid', gridTemplateColumns: '96px 22px 1fr', gap: 4, fontSize: 13 }}>
                  <span style={S.muted}>{fmtWhen(x.occurred_at)}</span>
                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: DOT[x.kind] ?? 'var(--color-text-muted)', marginTop: 5 }} />
                  <span><strong style={{ color: 'var(--color-heading)' }}>{x.summary}</strong><div style={S.muted}>{x.source_ref && !/^(touch|reply):|^(seed|manual|mcp)$/.test(x.source_ref) ? x.source_ref : `${x.kind.charAt(0).toUpperCase() + x.kind.slice(1)}${x.direction === 'in' ? ', inbound' : ''}`}{x.author?.startsWith('claude') ? ' · via Claude' : ''}</div></span>
                </li>
              ))}
              {!acts?.length && <li style={S.muted}>No activity yet.</li>}
            </ol>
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
          {tab === 'warm' && (
            <div className="card" style={{ ...S.card, padding: 16, fontSize: 13 }}>
              {lock?.lockType === 'referral' ? <p style={{ margin: 0 }}><strong style={{ color: 'var(--color-heading)' }}>{lock.heldBy}</strong> is introducing us. Cold outbound is paused while the referral is in progress.</p>
                : lock?.lockType === 'partner' ? <p style={{ margin: 0 }}>Owned by <strong style={{ color: 'var(--color-heading)' }}>{lock.heldBy}</strong>{lock.until ? ` until ${new Date(lock.until).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}. Work through the partner.</p>
                : <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>No warm path recorded. Referral matching (colleagues, clients, past-client champions) arrives with the Referrals engine.</p>}
            </div>
          )}
          {tab === 'research' && researchBrief && <ResearchBriefCard view={researchBrief} />}
          {tab === 'research' && (
            <div className="card table-wrap" style={{ padding: 0 }}>
              <table className="table">
                <thead><tr><th scope="col">Question</th><th scope="col">Answer</th><th scope="col">Quote and source</th><th scope="col">Confidence</th><th scope="col">By</th></tr></thead>
                <tbody>
                  {tableAnswers.map((r) => (
                    <tr key={r.question_key + r.campaign_id}>
                      <td>{r.question_key.replace(/_/g, ' ')}</td><td style={{ fontWeight: 600 }}>{r.value}</td>
                      <td>{r.quote && <div className="muted-sm">“{r.quote}”</div>}{r.source_url?.startsWith('http') && <a href={r.source_url} target="_blank" rel="noopener noreferrer">{new URL(r.source_url).hostname}</a>}</td>
                      <td><ConfidenceIndicator value={r.confidence} /></td><td>{r.overridden_by ? 'Person (override)' : r.author === 'claude' ? 'Claude' : r.author === 'automation' ? 'n8n' : 'Agent'}</td>
                    </tr>
                  ))}
                  {!tableAnswers.length && <tr><td colSpan={5} className="muted">Not researched yet.</td></tr>}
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
