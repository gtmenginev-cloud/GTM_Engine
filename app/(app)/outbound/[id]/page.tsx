import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Btn, CAMPAIGN_STATUS, Pill, S } from '@/components/design';
import { GatesView } from '@/components/outbound/GatesView';
import { RecipeEditor } from '@/components/outbound/RecipeEditor';
import { ResearchTable } from '@/components/outbound/ResearchTable';
import { RunResearch } from '@/components/outbound/RunResearch';
import { VendorDisplacementPanel } from '@/components/outbound/VendorDisplacementPanel';
import { ResearchBriefList } from '@/components/ResearchBrief';
import { loadCampaignBriefs } from '@/lib/outbound/briefs';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { loadGateBoard } from '@/lib/gates/board';
import { loadDeliverability } from '@/lib/gates/run';
import { VD_CAMPAIGN_NAME } from '@/lib/integrations/n8n/constants';
import { loadCampaignPage } from '@/lib/outbound/campaign';
import { routes } from '@/lib/routes';

const TABS = [
  { key: 'brief', label: 'Brief and recipe' },
  { key: 'research', label: 'Research table' },
  { key: 'gates', label: 'Accounts by gate' },
  { key: 'sequence', label: 'Sequence' },
  { key: 'results', label: 'Results' },
];
/** Only on the campaign fed by the n8n bridge (PHASE_N8N_BRIDGE.md section 7). */
const N8N_TAB = { key: 'n8n', label: 'Vendor displacement (n8n)' };
const CH: Record<string, string> = { email: 'Email', linkedin_task: 'LinkedIn', call_task: 'Call' };

/** Campaign detail (design/screens/Outbound-Campaign.dc.html). */
export default async function CampaignPage(props: PageProps<'/outbound/[id]'>) {
  const { id } = await props.params;
  const sp = await props.searchParams;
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
  const tabs = chain.campaign.name === VD_CAMPAIGN_NAME && !chain.parent ? [N8N_TAB, ...TABS] : TABS;
  const tab = typeof sp.tab === 'string' && tabs.some((t) => t.key === sp.tab) ? sp.tab : tabs === TABS ? 'research' : N8N_TAB.key;
  const own = levels.ownLevel === 'subcampaign' ? levels.sub : levels.campaign;
  const [{ data: owner }, { data: mailbox }, { data: steps }, { data: touches }, { data: ev }] = await Promise.all([
    chain.campaign.owner_user_id ? supabase.from('profiles').select('full_name').eq('user_id', chain.campaign.owner_user_id).maybeSingle() : Promise.resolve({ data: null }),
    chain.campaign.sender_mailbox_id ? supabase.from('mailboxes').select('address').eq('id', chain.campaign.sender_mailbox_id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from('sequences').select('id, sequence_steps(step_order, channel, day_offset, template), sequence_enrollments(current_step, status)').eq('campaign_id', id),
    supabase.from('touches').select('status, artifacts!inner(campaign_id, sequence_step), replies(classification)').eq('artifacts.campaign_id', id),
    supabase.from('events').select('kind, data').in('kind', ['kpi.meeting', 'kpi.qualified_outcome']).contains('data', { campaign_id: id }),
  ]);
  let creditsUsed: number | null = null;
  if (showCosts) {
    const { data: sp2 } = await createAdminClient().from('spend_ledger').select('units').eq('campaign_id', id).neq('provider', 'gemini');
    creditsUsed = (sp2 ?? []).reduce((s, r) => s + Number(r.units), 0);
  }
  const newCount = rows.filter((r) => r.status === 'queued' || r.status === 'failed').length;
  const researched = rows.filter((r) => Object.keys(r.cells).length > 0).length;
  const lowConf = rows.reduce((n, r) => n + Object.values(r.cells).filter((c) => c.status === 'draft' && !c.reviewed).length, 0);
  const sent = (touches ?? []).filter((t) => t.status === 'sent' || t.status === 'bounced');
  const interested = sent.filter((t) => ((t.replies ?? []) as { classification: string | null }[]).some((r) => r.classification === 'interested' || r.classification === 'later')).length;
  const meetings = (ev ?? []).filter((e) => e.kind === 'kpi.meeting').length;
  const sqls = (ev ?? []).filter((e) => e.kind === 'kpi.qualified_outcome').length;
  const deliv = await loadDeliverability(supabase, chain.campaign.sender_mailbox_id);
  const board = tab === 'gates' ? await loadGateBoard(supabase, id) : null;
  const briefs = tab === N8N_TAB.key ? await loadCampaignBriefs(supabase, id) : [];
  const status = CAMPAIGN_STATUS[chain.campaign.status] ?? chain.campaign.status;
  const tag = (t: string) => <Pill tone="neutral">{t}</Pill>;

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div>
          <Link href={routes.outboundCampaigns} style={{ fontSize: 13 }}>Outbound / Campaigns</Link>
          <h1 style={{ ...S.h1, margin: '4px 0 6px' }}>{chain.campaign.name}</h1>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Pill>{chain.offer.name}</Pill><Pill tone={status}>{status}</Pill>
            {tag(`Owner: ${owner?.full_name?.split(' ')[0] ?? 'unassigned'}`)}{tag(`Sender: ${mailbox?.address ?? 'none'}`)}
            {showCosts && tag(`${creditsUsed?.toLocaleString()} of ${chain.campaign.credit_budget.toLocaleString()} credits`)}
          </div>
          <div style={{ ...S.muted, fontSize: 12, marginTop: 6 }}>{chain.breadcrumb.join(' › ')}</div>
        </div>
        {operate && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Btn href={`${routes.outboundProspect}?campaign=${id}`}>Add accounts</Btn>
            <RunResearch campaignId={id} newCount={newCount} total={rows.length} jobs={jobs} />
          </div>
        )}
      </div>

      <nav aria-label="Campaign sections" style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <Link key={t.key} href={`/outbound/${id}?tab=${t.key}`} aria-current={t.key === tab ? 'page' : undefined}
            style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', borderBottom: `2px solid ${t.key === tab ? 'var(--color-primary)' : 'transparent'}`, color: t.key === tab ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)', font: '600 14px Inter,sans-serif', marginBottom: -1 }}>{t.label}</Link>
        ))}
      </nav>

      {tab === N8N_TAB.key && <VendorDisplacementPanel canOperate={operate} />}
      {tab === N8N_TAB.key && <ResearchBriefList items={briefs} />}

      {tab === 'research' && (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
            <p style={{ ...S.muted, margin: 0 }}>One row per account, one column per research question. Every answer has a source; low-confidence cells are amber. Click a cell to correct it.</p>
            <span style={S.muted}>{researched} of {rows.length} researched · {lowConf} cell{lowConf === 1 ? '' : 's'} need review</span>
          </div>
          <ResearchTable campaignId={id} questions={recipe.questions.filter((q) => q.stage >= 1).map((q) => ({ key: q.key, question: q.question, stage: q.stage, label: q.label }))} rows={rows} showCosts={showCosts} canEdit={operate} />
        </>
      )}

      {tab === 'gates' && board && (
        <>
          <div className="card" style={{ ...S.card, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {board.gates.map((g) => {
              const reached = g.pass + g.fail + g.blocked;
              const top = board.accounts.flatMap((a) => a.results.filter((r) => r.gate === g.gate && r.result === 'fail').map((r) => r.reason.split(';')[0])).reduce<Record<string, number>>((m, r) => ({ ...m, [r]: (m[r] ?? 0) + 1 }), {});
              const why = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([r, n]) => `${n} ${r.toLowerCase()}`).join('; ');
              return (
                <div key={g.gate} style={{ display: 'grid', gridTemplateColumns: '200px 1fr 60px', gap: 12, alignItems: 'center', fontSize: 13 }}>
                  <span style={{ fontWeight: 600, color: 'var(--color-heading)' }}>{g.gate} {g.name}</span>
                  <div style={{ height: 18, background: 'var(--color-surface-muted)', borderRadius: 4 }}><div style={{ width: `${(g.pass / Math.max(1, rows.length)) * 100}%`, height: 18, background: 'var(--color-primary)', borderRadius: 4 }} /></div>
                  <span style={{ textAlign: 'right', fontWeight: 600 }}>{g.pass}</span>
                  <span /><span style={{ ...S.muted, fontSize: 12, marginTop: -6 }}>{reached ? (why ? `Stopped: ${why}` : 'No failures') : 'Not reached yet'}</span><span />
                </div>
              );
            })}
          </div>
          <GatesView campaignId={id} board={board} canRun={operate} />
        </>
      )}

      {tab === 'sequence' && (
        <div className="card" style={{ ...S.card, padding: 16 }}>
          {(steps ?? []).length === 0 && <p style={S.muted}>No sequence yet.</p>}
          {(steps ?? []).map((s) => {
            const enr = (s.sequence_enrollments ?? []) as { current_step: number; status: string }[];
            return (
              <ol key={s.id} style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 14 }}>
                {((s.sequence_steps ?? []) as { step_order: number; channel: string; day_offset: number; template: string | null }[]).sort((a, b) => a.step_order - b.step_order).map((st) => {
                  const atStep = sent.filter((t) => (t.artifacts as unknown as { sequence_step: number | null }).sequence_step === st.step_order);
                  const ints = atStep.filter((t) => ((t.replies ?? []) as { classification: string | null }[]).some((r) => r.classification === 'interested' || r.classification === 'later')).length;
                  const doneN = enr.filter((e) => e.current_step >= st.step_order).length;
                  const stat = st.channel === 'email' ? (atStep.length ? `${atStep.length} sent · ${ints} interested` : 'not reached') : doneN ? `${doneN} done` : 'not reached';
                  return <li key={st.step_order}><strong style={{ color: 'var(--color-heading)' }}>Day {st.day_offset} · {CH[st.channel]}{st.channel === 'linkedin_task' ? ' (manual)' : ''}</strong> · {st.template} <span style={S.muted}>· {stat}</span></li>;
                })}
              </ol>
            );
          })}
          <p style={{ ...S.muted, margin: '12px 0 0' }}>Replies, out-of-office, job changes and new warm paths pause or stop the sequence automatically.</p>
        </div>
      )}

      {tab === 'brief' && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(360px,1fr))', gap: 16 }}>
            <div className="card" style={{ ...S.card, padding: 16, fontSize: 14, lineHeight: '22px' }}><h2 style={{ font: '600 16px Montserrat,sans-serif', margin: '0 0 8px', color: 'var(--color-heading)' }}>Brief</h2><p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{chain.campaign.brief ?? 'No brief yet.'}</p></div>
            <div className="card" style={{ ...S.card, padding: 16 }}><h2 style={{ font: '600 16px Montserrat,sans-serif', margin: '0 0 8px', color: 'var(--color-heading)' }}>Research recipe</h2>
              <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: '22px' }}>
                {recipe.questions.filter((q) => q.stage >= 1).map((q) => <li key={q.key}>{q.question}{q.pass_rule && 'in' in q.pass_rule ? ` Pass: ${q.pass_rule.in.join(' or ')}` : q.pass_rule && 'min' in q.pass_rule ? ` Pass: $${(q.pass_rule.min ?? 0) / 1e6}M to $${(q.pass_rule.max ?? 0) / 1e6}M` : ''}</li>)}
              </ol>
              <p style={{ ...S.muted, margin: '8px 0 0' }}>Sources: job posts, careers pages, Apollo technologies, news and press search. TheirStack and Sales Navigator by CSV import.</p></div>
          </div>
          <RecipeEditor campaignId={id} ownLevel={levels.ownLevel} effective={recipe} ownQuestions={(own?.questions as unknown[]) ?? []} ownOverrides={(own?.overrides as Record<string, unknown>) ?? {}} canEdit={operate} />
        </>
      )}

      {tab === 'results' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
          {[
            ['Interested replies', <>{interested} <span key="s" style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>of {sent.length}{sent.length ? ` (${Math.round((interested / sent.length) * 100)}%)` : ''}</span></>],
            ['Meetings', meetings], ['SQLs', sqls],
            ...(showCosts ? [['Credits per SQL', sqls ? Math.round((creditsUsed ?? 0) / sqls).toLocaleString() : 'n/a']] : []),
            ['Bounce rate', `${(deliv.bounceRate * 100).toFixed(1)}%`],
          ].map(([label, v]) => (
            <div key={String(label)} className="card" style={{ ...S.card, padding: 14 }}><div style={S.muted}>{label}</div><div style={{ font: '700 26px Montserrat,sans-serif', color: 'var(--color-heading)' }}>{v}</div></div>
          ))}
        </div>
      )}
    </>
  );
}
