import { Btn, PageTitle, S } from '@/components/design';
import { ProspectSearch } from '@/components/outbound/ProspectSearch';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { loadEffectiveRecipe } from '@/lib/research/load';
import { routes } from '@/lib/routes';

export const metadata = { title: 'Prospect search · GTM Engine' };

/** Prospect search (design/screens/Outbound-Prospect.dc.html). Filters start from the chosen campaign's ICP. */
export default async function ProspectsPage(props: PageProps<'/outbound/prospects'>) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const supabase = await createClient();
  const { data: camps } = await supabase.from('campaigns').select('id, name, offer_id, parent_campaign_id, status, credit_budget, offers(name)').in('status', ['active', 'draft', 'review']).order('name');
  const leafs = (camps ?? []).filter((c) => !(camps ?? []).some((x) => x.parent_campaign_id === c.id) || c.parent_campaign_id);
  const def = typeof sp.campaign === 'string' ? sp.campaign : leafs.find((c) => c.name.includes('wave 3'))?.id ?? leafs[0]?.id ?? null;
  let preset = { name: 'none', filters: { titles: ['CTO', 'VP Engineering', 'Head of IT', 'CFO'], locations: ['United States'], employees: '50,500', industries: [] as string[] } };
  let budgetLeft: number | null = null;
  if (def) {
    const { recipe, chain } = await loadEffectiveRecipe(supabase, def);
    const o = recipe.overrides;
    preset = {
      name: chain.offer.name,
      filters: {
        titles: (o.personas ?? preset.filters.titles).slice(0, 5),
        locations: (o.regions ?? ['US']).map((r) => (r === 'US' ? 'United States' : r)),
        employees: o.employees ? `${o.employees.min},${o.employees.max}` : '50,500',
        industries: (o.industries ?? []).slice(0, 4),
      },
    };
    if (can.seeCosts(user.roles)) {
      const { data: s } = await createAdminClient().from('spend_ledger').select('units').eq('campaign_id', def).neq('provider', 'gemini');
      budgetLeft = chain.campaign.credit_budget - (s ?? []).reduce((a, r) => a + Number(r.units), 0);
    }
  }
  return (
    <main style={S.main}>
      <PageTitle title="Prospect search" sub="Searches Apollo's database at no credit cost. Only the people you add are enriched." actions={<Btn href={routes.crmAccounts}>Add from the CRM</Btn>} />
      <ProspectSearch
        campaigns={leafs.map((c) => ({ id: c.id, label: `${(c.offers as unknown as { name: string } | null)?.name ?? ''} › ${c.name}`, short: c.name }))}
        defaultCampaign={def}
        preset={preset}
        apolloConfigured={Boolean(process.env.APOLLO_API_KEY)}
        budgetLeft={budgetLeft}
      />
    </main>
  );
}
