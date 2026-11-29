import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { StatusBadge } from '@/components/StatusBadge';
import { BudgetsEditor, ConnectorTokens, ResumeJobs } from '@/components/admin/AdminControls';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { getMonthlySpend } from '@/lib/budget/summary';
import { createClient } from '@/lib/db/server';

export const metadata = { title: 'Integrations · GTM Engine' };
const has = (...k: string[]) => k.every((x) => Boolean(process.env[x]));

export default async function IntegrationsPage() {
  const user = await requireUser();
  const db = await createClient();
  const admin = can.seeCosts(user.roles);
  const mail = process.env.MAIL_PROVIDER ?? 'gmail';
  const integrations = [
    { name: 'Supabase', ok: true, role: 'Database, auth, RLS', detail: 'Connected' },
    { name: 'Gemini', ok: has('GEMINI_API_KEY'), role: 'Extraction and drafting', detail: has('GEMINI_API_KEY') ? `${process.env.GEMINI_MODEL_EXTRACT || 'gemini-3.5-flash-lite'} / ${process.env.GEMINI_MODEL_DRAFT || 'gemini-3.8-flash'}` : 'GEMINI_API_KEY not set' },
    { name: 'Firecrawl', ok: has('FIRECRAWL_API_KEY'), role: 'Web research (map, scrape, search)', detail: has('FIRECRAWL_API_KEY') ? 'Key set' : 'FIRECRAWL_API_KEY not set' },
    { name: 'Apollo', ok: has('APOLLO_API_KEY'), role: 'Company and people data; email-only enrichment', detail: has('APOLLO_API_KEY') ? 'Key set' : 'APOLLO_API_KEY not set' },
    { name: `Mail (${mail})`, ok: mail === 'mock' ? false : mail === 'graph' ? has('MS_GRAPH_TENANT_ID', 'MS_GRAPH_CLIENT_ID', 'MS_GRAPH_CLIENT_SECRET') : has('GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET', 'GMAIL_REFRESH_TOKEN'), role: 'Send approved email; read replies', detail: mail === 'mock' ? 'MOCK provider: nothing is delivered' : `Test mailbox: ${process.env.TEST_RECIPIENT_MAILBOX ?? 'not set'}` },
    { name: 'Claude (MCP connector)', ok: true, role: 'Deep research and drafting from Claude seats', detail: `${process.env.NEXT_PUBLIC_APP_URL ?? ''}/api/mcp/<token>` },
    { name: 'Semrush, GA4, Slack, WordPress', ok: false, role: 'After the hackathon', detail: 'Not connected (D5, D14, D19)' },
  ];
  const [spend, { data: budgets }, { data: state }, { data: alerts }, { data: tokens }] = await Promise.all([
    admin ? getMonthlySpend() : Promise.resolve(null),
    admin ? db.from('budgets').select('id, scope, provider, limit_units, campaign_id, campaigns(name)').order('scope') : Promise.resolve({ data: null }),
    db.from('system_state').select('kill_switch, jobs_paused, jobs_paused_reason, set_at').single(),
    db.from('events').select('kind, data, at').in('kind', ['budget.exceeded', 'job.failed']).order('at', { ascending: false }).limit(10),
    db.from('mcp_tokens').select('id, name, created_at, last_used_at, revoked_at').order('created_at', { ascending: false }),
  ]);
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Integrations" subtitle="What the platform is connected to and the limits it works within. Costs are visible to Admins only." />
      {state?.jobs_paused && (
        <div role="alert" className="card" style={{ background: 'var(--color-warning-soft)' }}>
          <strong className="strong">Background jobs are paused.</strong> {state.jobs_paused_reason}
          {admin && <div style={{ marginTop: 8 }}><ResumeJobs /></div>}
        </div>
      )}
      <SectionCard title="Integrations">
        <table className="table" style={{ marginTop: 8 }}>
          <thead><tr><th scope="col">Service</th><th scope="col">Status</th><th scope="col">Used for</th><th scope="col">Detail</th></tr></thead>
          <tbody>{integrations.map((i) => <tr key={i.name}><td style={{ fontWeight: 600 }}>{i.name}</td><td><StatusBadge status={i.ok ? 'active' : 'pending'} label={i.ok ? 'Connected' : 'Not connected'} /></td><td>{i.role}</td><td className="muted-sm">{i.detail}</td></tr>)}</tbody>
        </table>
      </SectionCard>
      {admin && spend && (
        <SectionCard title="Spend and budgets (admin)" subtitle="Every external call checks the budget first. Over the monthly limit, background jobs pause and this page alerts.">
          <dl className="kv" style={{ marginTop: 8 }}>
            <dt>Apollo</dt><dd>{spend.apolloUsed} of {spend.apolloLimit} credits this month</dd>
            <dt>Firecrawl</dt><dd>{spend.firecrawlUsed} of {spend.firecrawlLimit} credits this month</dd>
            <dt>Gemini</dt><dd>${spend.geminiUsd.toFixed(3)} of ${spend.geminiLimitUsd} this month (paid-tier equivalent; $0 on the free tier)</dd>
          </dl>
          <BudgetsEditor budgets={(budgets ?? []).map((b) => ({ id: b.id, label: `${b.scope === 'month' ? 'Monthly' : `Campaign: ${(b.campaigns as unknown as { name: string } | null)?.name}`} · ${b.provider}`, limit: Number(b.limit_units) }))} />
        </SectionCard>
      )}
      <SectionCard title="Alerts">
        <ul style={{ paddingLeft: 18, fontSize: 13 }}>{(alerts ?? []).map((a, i) => <li key={i}><strong>{a.kind}</strong> · {new Date(a.at).toLocaleString()} · {String((a.data as Record<string, unknown>)?.reason ?? (a.data as Record<string, unknown>)?.error ?? '')}</li>)}{!alerts?.length && <li className="muted">None.</li>}</ul>
      </SectionCard>
      <SectionCard title="Claude connector" subtitle="Add GTM Engine to Claude as a custom connector (a Team plan Owner adds it; the app must be reachable on the public internet). Each person uses their own token; tools enforce their role and can never send.">
        <ConnectorTokens tokens={tokens ?? []} appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ''} />
      </SectionCard>
    </main>
  );
}
