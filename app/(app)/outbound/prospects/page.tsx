import { PageHeader } from '@/components/PageHeader';
import { ProspectSearch } from '@/components/outbound/ProspectSearch';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';

export const metadata = { title: 'Prospect search · GTM Engine' };

export default async function ProspectsPage(props: PageProps<'/outbound/prospects'>) {
  await requireUser();
  const sp = await props.searchParams;
  const supabase = await createClient();
  const q = typeof sp.q === 'string' ? sp.q : '';
  const [{ data: camps }, { data: offers }, { data: crm }] = await Promise.all([
    supabase.from('campaigns').select('id, name, offer_id, parent_campaign_id, status').neq('status', 'done').order('name'),
    supabase.from('offers').select('id, name'),
    supabase.from('accounts').select('id, name, domain, industry, employees, lifecycle, account_locks(lock_type, until)').eq('lifecycle', 'Target').ilike('name', `%${q}%`).order('name').limit(50),
  ]);
  const label = (c: { name: string; offer_id: string; parent_campaign_id: string | null }) => {
    const parent = camps?.find((p) => p.id === c.parent_campaign_id);
    return [offers?.find((o) => o.id === c.offer_id)?.name, parent?.name, c.name].filter(Boolean).join(' › ');
  };
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader title="Prospect search" subtitle="Find companies in Apollo or the CRM and add them to a campaign. Credit cost is shown before anything is spent." />
      <ProspectSearch
        campaigns={(camps ?? []).map((c) => ({ id: c.id, label: label(c) }))}
        defaultCampaign={typeof sp.campaign === 'string' ? sp.campaign : null}
        crm={(crm ?? []).map((a) => ({ id: a.id, name: a.name, domain: a.domain, industry: a.industry, employees: a.employees, locked: ([] as { lock_type: string; until: string | null }[]).concat((a.account_locks ?? []) as never).some((l) => l.lock_type !== 'none' && (!l.until || new Date(l.until) > new Date())) }))}
        crmQuery={q}
        apolloConfigured={Boolean(process.env.APOLLO_API_KEY)}
      />
    </main>
  );
}
