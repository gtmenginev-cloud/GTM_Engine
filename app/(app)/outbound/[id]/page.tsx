import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { Tabs } from '@/components/Tabs';
import { GatesView } from '@/components/outbound/GatesView';
import { RecipeEditor } from '@/components/outbound/RecipeEditor';
import { ResearchTable } from '@/components/outbound/ResearchTable';
import { RunResearch } from '@/components/outbound/RunResearch';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { loadCampaignPage } from '@/lib/outbound/campaign';
import { loadGateBoard } from '@/lib/gates/board';
import { routes } from '@/lib/routes';

const TABS = [
  { key: 'brief', label: 'Brief and recipe' },
  { key: 'research', label: 'Research table' },
  { key: 'gates', label: 'Accounts by gate' },
  { key: 'sequence', label: 'Sequence' },
  { key: 'results', label: 'Results' },
];

export default async function CampaignPage(props: PageProps<'/outbound/[id]'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const tab = typeof sp.tab === 'string' && TABS.some((t) => t.key === sp.tab) ? sp.tab : 'research';
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const user = await requireUser();
  const supabase = await createClient();
  const showCosts = can.seeCosts(user.roles);
  const operate = can.operate(user.roles);
  let data;
  try {
    data = await loadCampaignPage(supabase, showCosts ? createAdminClient() : null, id);
  } catch {
    notFound();
  }
  const { chain, recipe, levels, rows, jobs } = data;
  const own = levels.ownLevel === 'subcampaign' ? levels.sub : levels.campaign;
  const [{ data: owner }, { data: mailbox }, { data: steps }] = await Promise.all([
    chain.campaign.owner_user_id ? supabase.from('profiles').select('full_name').eq('user_id', chain.campaign.owner_user_id).maybeSingle() : Promise.resolve({ data: null }),
    chain.campaign.sender_mailbox_id ? supabase.from('mailboxes').select('address').eq('id', chain.campaign.sender_mailbox_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('sequences').select('name, sequence_steps(step_order, channel, day_offset, template)').eq('campaign_id', id),
  ]);
  let creditsUsed: number | null = null;
  if (showCosts) {
    const { data: sp2 } = await createAdminClient().from('spend_ledger').select('units').eq('campaign_id', id).neq('provider', 'gemini');
    creditsUsed = (sp2 ?? []).reduce((s, r) => s + Number(r.units), 0);
  }
  const newCount = rows.filter((r) => r.status === 'queued' || r.status === 'failed').length;
  const lowConf = rows.reduce((n, r) => n + Object.values(r.cells).filter((c) => c.status === 'draft' && !c.reviewed).length, 0);

  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="crumbs"><Link href={routes.outboundCampaigns}>Outbound</Link> › {chain.breadcrumb.map((b, i) => <span key={i}>{b}</span>)}</div>
      <PageHeader
        title={chain.breadcrumb.join(' › ')}
        subtitle={`Owner: ${owner?.full_name ?? 'unassigned'} · Sender: ${mailbox?.address ?? 'none'}${showCosts ? ` · ${creditsUsed} of ${chain.campaign.credit_budget} credits used` : ''}`}
        actions={
          operate ? (
            <>
              <Link className="btn btn--secondary" href={`${routes.outboundProspect}?campaign=${id}`}>Add accounts</Link>
              <RunResearch campaignId={id} newCount={newCount} total={rows.length} jobs={jobs} />
            </>
          ) : null
        }
      />
      <div className="row"><StatusBadge status={chain.campaign.status} /></div>
      <Tabs tabs={TABS} active={tab} base={`/outbound/${id}`} />

      {tab === 'brief' && (
        <>
          <SectionCard title="Brief">
            <p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap' }}>{chain.campaign.brief ?? 'No brief yet.'}</p>
          </SectionCard>
          <RecipeEditor
            campaignId={id}
            ownLevel={levels.ownLevel}
            effective={recipe}
            ownQuestions={(own?.questions as unknown[]) ?? []}
            ownOverrides={(own?.overrides as Record<string, unknown>) ?? {}}
            canEdit={operate}
          />
        </>
      )}

      {tab === 'research' && (
        <>
          <p className="muted" style={{ margin: 0 }}>
            One row per account, one column per research question. Every answer has a source; low-confidence cells are amber and marked Review. Click a cell to see the quote or correct it.
            {' '}{rows.filter((r) => r.stageReached >= 0).length} of {rows.length} researched · {lowConf} cell{lowConf === 1 ? '' : 's'} need review
          </p>
          <ResearchTable campaignId={id} questions={recipe.questions.map((q) => ({ key: q.key, question: q.question, stage: q.stage }))} rows={rows} showCosts={showCosts} canEdit={operate} />
        </>
      )}

      {tab === 'gates' && <GatesView campaignId={id} board={await loadGateBoard(supabase, id)} canRun={operate} />}

      {tab === 'sequence' && (
        <SectionCard title="Sequence" subtitle="Replies, out-of-office, job changes and new warm paths pause or stop the sequence automatically. LinkedIn steps are manual tasks.">
          {(steps ?? []).length === 0 && <p className="muted">No sequence yet.</p>}
          {(steps ?? []).map((s) => (
            <ol key={s.name} style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 14, lineHeight: '24px' }}>
              {((s.sequence_steps ?? []) as { step_order: number; channel: string; day_offset: number; template: string | null }[])
                .sort((a, b) => a.step_order - b.step_order)
                .map((st) => (
                  <li key={st.step_order}>Day {st.day_offset} · {st.channel === 'email' ? 'Email' : st.channel === 'linkedin_task' ? 'LinkedIn (manual task)' : 'Call (manual task)'} · {st.template}</li>
                ))}
            </ol>
          ))}
        </SectionCard>
      )}

      {tab === 'results' && (
        <SectionCard title="Results" subtitle="Interested replies, meetings and SQLs. Opens and clicks are not tracked.">
          <dl className="kv" style={{ marginTop: 10 }}>
            <dt>Accounts</dt><dd>{rows.length}</dd>
            <dt>Passed research</dt><dd>{rows.filter((r) => r.status === 'passed' || r.status === 'contacted').length}</dd>
            <dt>Stopped early</dt><dd>{rows.filter((r) => r.status === 'stopped').length} (no stage-2 credits spent)</dd>
            <dt>Failed pass rule</dt><dd>{rows.filter((r) => r.status === 'failed').length}</dd>
            <dt>Contacted</dt><dd>{rows.filter((r) => r.status === 'contacted').length}</dd>
          </dl>
          <p className="muted-sm">Full funnel with baseline: Manager Home KPI panel.</p>
        </SectionCard>
      )}
    </main>
  );
}
