import { Card, PageTitle, Pill, S } from '@/components/design';
import { AutonomyEditor, BudgetsEditor, ConnectorTokens, ResumeJobs, RunEvalsButton } from '@/components/admin/AdminControls';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { getMonthlySpend } from '@/lib/budget/summary';
import { createClient } from '@/lib/db/server';

export const metadata = { title: 'Integrations and guardrails · GTM Engine' };
const has = (...k: string[]) => k.every((x) => Boolean(process.env[x]));

/** Integrations and guardrails (design/screens/Admin-Integrations.dc.html). Statuses come from the server's configuration. */
export default async function IntegrationsPage() {
  const user = await requireUser();
  const db = await createClient();
  const admin = can.seeCosts(user.roles);
  const mail = process.env.MAIL_PROVIDER ?? 'gmail';
  const [spend, { data: budgets }, { data: state }, { data: alerts }, { data: tokens }, { data: autonomy }, { data: runs }, { data: mailboxes }] = await Promise.all([
    admin ? getMonthlySpend() : Promise.resolve(null),
    admin ? db.from('budgets').select('id, scope, provider, limit_units, campaign_id, campaigns(name)').order('scope') : Promise.resolve({ data: null }),
    db.from('system_state').select('kill_switch, jobs_paused, jobs_paused_reason').single(),
    db.from('events').select('kind, data, at').in('kind', ['budget.exceeded', 'job.failed']).order('at', { ascending: false }).limit(10),
    db.from('mcp_tokens').select('id, name, created_at, last_used_at, revoked_at').order('created_at', { ascending: false }),
    db.from('autonomy_settings').select('id, action, level, approver_rule, daily_cap'),
    db.from('eval_runs').select('run_id, passed, detail, at').order('at', { ascending: false }).limit(30),
    db.from('mailboxes').select('daily_cap'),
  ]);
  type St = 'Connected' | 'Not connected' | 'Manual only' | 'Partial' | 'Demo mode';
  const tone: Record<St, string> = { Connected: 'success', 'Not connected': 'danger', 'Manual only': 'neutral', Partial: 'warning', 'Demo mode': 'warning' };
  const cards: { name: string; status: St; role: string; lines: string[] }[] = [
    { name: 'Apollo', status: has('APOLLO_API_KEY') ? 'Connected' : 'Not connected', role: 'People data: search and enrichment only', lines: [spend ? `${(spend.apolloLimit - spend.apolloUsed).toLocaleString()} of ${spend.apolloLimit.toLocaleString()} credits left this month` : 'Credits visible to admins', 'Email-only enrichment by default', has('APOLLO_API_KEY') ? 'Key set on the server' : 'Set APOLLO_API_KEY to connect'] },
    { name: 'Firecrawl', status: has('FIRECRAWL_API_KEY') ? 'Connected' : 'Not connected', role: 'Web research: map, scrape, search', lines: [spend ? `${spend.firecrawlUsed.toLocaleString()} of ${spend.firecrawlLimit.toLocaleString()} credits used this month` : '', has('FIRECRAWL_API_KEY') ? 'Key set on the server' : 'Set FIRECRAWL_API_KEY to connect'] },
    { name: 'Gemini', status: has('GEMINI_API_KEY') ? 'Connected' : 'Not connected', role: 'Extraction, drafting, reply classification, Ask', lines: [`Cost cap: $${spend?.geminiLimitUsd ?? 10} a month; free tier for synthetic and public data`, `${process.env.GEMINI_MODEL_EXTRACT || 'gemini-3.5-flash-lite'} / ${process.env.GEMINI_MODEL_DRAFT || 'gemini-3.8-flash'}`] },
    { name: 'Google Workspace · Gmail', status: mail === 'mock' ? 'Demo mode' : has('GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN') ? 'Connected' : 'Not connected', role: 'Sign-in, and sending from the test mailbox', lines: [mail === 'mock' ? 'MOCK mail provider: nothing is delivered' : `Test mailbox: ${process.env.TEST_RECIPIENT_MAILBOX ?? 'not set'}`, 'Leadership inboxes not connected by choice (D20)'] },
    { name: 'Microsoft 365 · Graph', status: has('MS_GRAPH_TENANT_ID', 'MS_GRAPH_CLIENT_ID', 'MS_GRAPH_CLIENT_SECRET') ? 'Connected' : 'Not connected', role: 'Campaign sender mailboxes', lines: [`${mailboxes?.length ?? 0} mailbox${mailboxes?.length === 1 ? '' : 'es'}, ${mailboxes?.[0]?.daily_cap ?? 30} sends a day each`, 'Replies read back and classified'] },
    { name: 'Claude connector (MCP)', status: 'Connected', role: 'Deep research and drafting from Claude seats', lines: ['Per-person tokens below; tools respect roles and cannot send'] },
    { name: 'LinkedIn', status: 'Manual only', role: 'Posts, connects, comments', lines: ['No automation: the platform prepares text and opens LinkedIn; the person taps Done'] },
    { name: 'Semrush', status: 'Not connected', role: 'SEO and AI visibility', lines: ['After the hackathon (D14)'] },
    { name: 'Slack', status: 'Not connected', role: 'Referral cards, approvals, alerts', lines: ['Needs a Slack app installed by an admin (D5)'] },
  ];
  const lastRun = runs?.[0]?.run_id;
  const run = (runs ?? []).filter((r) => r.run_id === lastRun);
  const metric = (m: string) => { const xs = run.filter((r) => (r.detail as { metric?: string }).metric === m); return xs.length ? `${Math.round((xs.filter((r) => r.passed).length / xs.length) * 100)}%` : 'n/a'; };

  return (
    <main style={S.main}>
      <PageTitle title="Integrations and guardrails" sub="What the platform is connected to, what it may do on its own, and the limits it works within." />
      {state?.jobs_paused && <div role="alert" className="card" style={{ ...S.card, padding: 16, background: 'var(--color-warning-soft)' }}><strong style={{ color: 'var(--color-heading)' }}>Background jobs are paused.</strong> {state.jobs_paused_reason}{admin && <div style={{ marginTop: 8 }}><ResumeJobs /></div>}</div>}
      <h2 style={{ ...S.h2, marginBottom: -8 }}>Integrations</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(320px,1fr))', gap: 16 }}>
        {cards.map((c) => (
          <section key={c.name} className="card" style={{ ...S.card, padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}><h3 style={{ ...S.h2, fontSize: 16 }}>{c.name}</h3><Pill tone={tone[c.status]}>{c.status}</Pill></div>
            <div style={{ ...S.muted, fontSize: 12, margin: '6px 0 10px' }}>{c.role}</div>
            {c.lines.filter(Boolean).map((l) => <div key={l} style={{ fontSize: 13, lineHeight: '20px' }}>{l}</div>)}
          </section>
        ))}
      </div>
      <Card title="Autonomy by action" id="aut" aside={<span style={{ ...S.muted, fontSize: 12 }}>L0 suggest · L1 draft and approve · L2 act and notify · L3 fully automatic</span>}>
        <AutonomyEditor rows={autonomy ?? []} canEdit={admin} />
      </Card>
      <Card title="Golden evals" id="ev" aside={admin ? <RunEvalsButton /> : null}
        sub={lastRun ? `Last run ${new Date(run[0].at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}: ${run.filter((r) => r.passed).length} of 15 cases pass${15 - run.length ? ` (${15 - run.length} skipped: needs GEMINI_API_KEY)` : ''} · grounding ${metric('grounding')} · anti-slop ${metric('anti_slop')} · ICP accuracy ${metric('icp')}` : 'Not run yet.'} />
      {admin && spend && (
        <Card title="Budgets (admin)" sub="Every external call checks the budget first. Over the monthly limit, background jobs pause and an alert appears here.">
          <BudgetsEditor budgets={(budgets ?? []).map((b) => ({ id: b.id, label: `${b.scope === 'month' ? 'Monthly' : `Campaign: ${(b.campaigns as unknown as { name: string } | null)?.name}`} · ${b.provider}`, limit: Number(b.limit_units) }))} />
        </Card>
      )}
      {(alerts ?? []).length > 0 && (
        <Card title="Alerts"><ul style={{ paddingLeft: 18, fontSize: 13 }}>{(alerts ?? []).map((a, i) => <li key={i}><strong>{a.kind}</strong> · {new Date(a.at).toLocaleString()} · {String((a.data as Record<string, unknown>)?.reason ?? (a.data as Record<string, unknown>)?.error ?? '')}</li>)}</ul></Card>
      )}
      <Card title="Claude connector" sub="Add GTM Engine to Claude as a custom connector (a Team plan Owner adds it; the app must be reachable on the public internet). Each person uses their own token.">
        <ConnectorTokens tokens={tokens ?? []} appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ''} />
      </Card>
    </main>
  );
}
