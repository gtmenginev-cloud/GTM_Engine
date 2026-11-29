import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { Tag } from '@/components/Tag';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { getMonthlySpend } from '@/lib/budget/summary';
import { createClient } from '@/lib/db/server';
import { accountPath, campaignPath, inboxItemPath, routes } from '@/lib/routes';

export const metadata = { title: 'Home · GTM Engine' };

type Task = { type: 'Approve' | 'Reply' | 'LinkedIn' | 'Research'; title: string; sub: string; href: string; cta: string };

/** Campaign Home: today's task queue, new signals, CRM data health. All from the database. */
export default async function CampaignHome() {
  const user = await requireUser();
  const db = await createClient();
  const since7 = new Date(Date.now() - 7 * 864e5).toISOString();
  const since14 = new Date(Date.now() - 14 * 864e5).toISOString();
  const [{ data: approvals }, { data: replies }, { data: review }, { data: enroll }, { data: signals }, { count: bounced }, { count: past }, { data: names }] = await Promise.all([
    db.from('approvals').select('artifact_id, approver_user_id, artifacts(cohort, accounts(name), people(full_name))').eq('state', 'pending').limit(100),
    db.from('replies').select('id, classification, needs_review, body_excerpt, received_at, touches(artifact_id, artifacts(accounts(id, name)))').gte('received_at', since14).order('received_at', { ascending: false }).limit(30),
    db.from('research_answers').select('campaign_id, account_id').eq('status', 'draft').is('reviewed_by', null),
    db.from('sequence_enrollments').select('id, current_step, created_at, people(full_name, title, accounts(name)), sequences(campaign_id, sequence_steps(step_order, channel, day_offset, template))').eq('status', 'active').limit(100),
    db.from('signals').select('id, summary, source_url, detected_at, accounts(id, name)').gte('detected_at', since7).eq('status', 'active').order('detected_at', { ascending: false }).limit(8),
    db.from('people').select('id', { count: 'exact', head: true }).eq('status', 'bounced'),
    db.from('accounts').select('id', { count: 'exact', head: true }).eq('lifecycle', 'Past client'),
    db.from('accounts').select('name'),
  ]);
  const tasks: Task[] = [];
  const cohorts = new Map<string, { n: number; first: string }>();
  for (const a of (approvals ?? []).filter((x) => !x.approver_user_id || x.approver_user_id === user.id)) {
    const c = (a.artifacts as unknown as { cohort: string | null } | null)?.cohort ?? 'Drafts';
    cohorts.set(c, { n: (cohorts.get(c)?.n ?? 0) + 1, first: cohorts.get(c)?.first ?? a.artifact_id });
  }
  for (const [c, v] of cohorts) tasks.push({ type: 'Approve', title: `${v.n} draft${v.n > 1 ? 's' : ''} · ${c}`, sub: 'Evidence and guard results beside each draft', href: inboxItemPath(v.first), cta: 'Review' });
  for (const r of (replies ?? []).filter((x) => x.needs_review || x.classification === 'interested' || x.classification === 'later')) {
    const acc = ((r.touches as unknown as { artifacts: { accounts: { id: string; name: string } } } | null)?.artifacts?.accounts) ?? null;
    tasks.push({ type: 'Reply', title: `${acc?.name ?? 'Reply'}: "${(r.body_excerpt ?? '').slice(0, 70)}"`, sub: r.classification ? `Classified: ${r.classification.replace('_', ' ')}` : 'Needs classification', href: acc ? accountPath(acc.id) : routes.inbox, cta: 'Handle' });
  }
  // LinkedIn steps due: manual tasks with copy-and-open (no automation, D6).
  for (const e of enroll ?? []) {
    const steps = ((e.sequences as unknown as { sequence_steps: { step_order: number; channel: string; day_offset: number; template: string | null }[] } | null)?.sequence_steps ?? []).sort((a, b) => a.step_order - b.step_order);
    const next = steps.find((s) => s.step_order === e.current_step + 1);
    if (next?.channel === 'linkedin_task' && Date.now() >= new Date(e.created_at).getTime() + next.day_offset * 864e5) {
      const p = e.people as unknown as { full_name: string; title: string | null; accounts: { name: string } | null } | null;
      tasks.push({ type: 'LinkedIn', title: `Connect with ${p?.full_name}, ${p?.title ?? ''} at ${p?.accounts?.name ?? ''}`, sub: `Step ${next.step_order} · manual: copy the note and open LinkedIn`, href: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${p?.full_name ?? ''} ${p?.accounts?.name ?? ''}`)}`, cta: 'Open' });
    }
  }
  const byCamp = new Map<string, Set<string>>();
  for (const r of review ?? []) if (r.campaign_id) byCamp.set(r.campaign_id, (byCamp.get(r.campaign_id) ?? new Set()).add(r.account_id));
  for (const [cid, accs] of byCamp) tasks.push({ type: 'Research', title: `${accs.size} account${accs.size > 1 ? 's' : ''} with low-confidence answers to review`, sub: 'Gate 3 waits on these', href: campaignPath(cid, 'research'), cta: 'Review' });

  const dupes = Object.entries((names ?? []).reduce<Record<string, number>>((m, a) => ({ ...m, [a.name.toLowerCase()]: (m[a.name.toLowerCase()] ?? 0) + 1 }), {})).filter(([, n]) => n > 1).length;
  const spend = can.seeCosts(user.roles) ? await getMonthlySpend() : null;
  const tone = { Approve: 'primary', Reply: 'success', LinkedIn: 'neutral', Research: 'warning' } as const;

  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader title={`Today, ${user.fullName.split(' ')[0]}`} subtitle={`${tasks.length} task${tasks.length === 1 ? '' : 's'} in your queue.`}
        actions={<><Link className="btn btn--secondary" href={routes.outboundProspect}>Find prospects</Link><Link className="btn btn--primary" href={routes.outboundCampaigns}>Campaigns</Link></>} />
      <SectionCard title="Task queue">
        <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0' }}>
          {tasks.map((t, i) => (
            <li key={i} className="row" style={{ justifyContent: 'space-between', padding: '10px 0', borderTop: i ? '1px solid var(--color-divider)' : 0 }}>
              <span><Tag tone={tone[t.type]}>{t.type}</Tag> <strong className="strong">{t.title}</strong><div className="muted-sm">{t.sub}</div></span>
              <Link className={`btn btn--sm ${t.type === 'Approve' ? 'btn--primary' : 'btn--secondary'}`} href={t.href} {...(t.type === 'LinkedIn' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{t.cta}</Link>
            </li>
          ))}
          {!tasks.length && <li className="muted">Nothing to do right now.</li>}
        </ul>
      </SectionCard>
      <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
        <SectionCard title="New signals this week" style={{ flex: '1 1 340px' }}>
          <ul style={{ paddingLeft: 18, margin: '8px 0 0', fontSize: 13, lineHeight: '22px' }}>
            {(signals ?? []).map((s) => {
              const a = s.accounts as unknown as { id: string; name: string } | null;
              return <li key={s.id}><Link href={accountPath(a?.id ?? '')}>{a?.name}</Link>: {s.summary} {s.source_url && <a href={s.source_url} target="_blank" rel="noopener noreferrer">source</a>}</li>;
            })}
            {!signals?.length && <li className="muted">No new signals.</li>}
          </ul>
        </SectionCard>
        <SectionCard title="CRM data health" style={{ flex: '1 1 340px' }}>
          <dl className="kv" style={{ marginTop: 8 }}>
            <dt>Possible duplicate names</dt><dd><Link href={routes.crmAccounts}>{dupes}</Link></dd>
            <dt>Bounced contacts</dt><dd>{bounced ?? 0}</dd>
            <dt>Past clients (billing stopped)</dt><dd><Link href={`${routes.crmAccounts}?lifecycle=Past%20client`}>{past ?? 0}</Link></dd>
            {spend && (<><dt>Apollo credits (admin)</dt><dd>{spend.apolloUsed} of {spend.apolloLimit} this month</dd><dt>Firecrawl credits (admin)</dt><dd>{spend.firecrawlUsed} of {spend.firecrawlLimit}</dd></>)}
          </dl>
        </SectionCard>
      </div>
    </main>
  );
}
