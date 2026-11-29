'use server';

import { revalidatePath } from 'next/cache';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { ApolloProvider, mapEmailStatus } from '@/lib/providers/people/apollo';
import { committeeRoleFor } from '@/lib/outbound/committee';

export type ProspectRow = {
  key: string; source: 'apollo' | 'crm'; apolloId: string | null; personId: string | null; accountId: string | null;
  name: string; title: string | null; company: string; size: number | null; location: string | null;
  crm: 'In CRM' | 'New' | 'Client' | 'Partner lock' | 'Do not contact' | 'Excluded'; email: string;
};
export type ProspectFilters = { titles: string[]; locations: string[]; employees: string; industries: string[] };

const RANGE: Record<string, [number, number]> = { '1,50': [1, 50], '50,500': [50, 500], '50,1000': [50, 1000], '500,5000': [500, 5000] };

async function crmStatus(db: Awaited<ReturnType<typeof createClient>>, names: string[]) {
  const { data } = names.length ? await db.from('accounts').select('id, name, domain, lifecycle, account_locks(lock_type, until)').in('name', names) : { data: [] as never[] };
  const { data: sup } = data?.length ? await db.from('suppressions').select('domain').in('domain', data.map((a) => a.domain)) : { data: [] as { domain: string }[] };
  return (name: string): { status: ProspectRow['crm']; accountId: string | null } => {
    const a = (data ?? []).find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!a) return { status: 'New', accountId: null };
    const lock = ([] as { lock_type: string; until: string | null }[]).concat((a.account_locks ?? []) as never).find((l) => l.lock_type !== 'none' && (!l.until || new Date(l.until) > new Date()));
    if ((sup ?? []).some((s) => s.domain === a.domain)) return { status: 'Do not contact', accountId: a.id };
    if (lock?.lock_type === 'client' || a.lifecycle === 'Current client') return { status: 'Client', accountId: a.id };
    if (lock) return { status: 'Partner lock', accountId: a.id };
    if (a.lifecycle === 'Excluded') return { status: 'Excluded', accountId: a.id };
    return { status: 'In CRM', accountId: a.id };
  };
}

/** People search. Apollo People API Search is free (no emails); without an Apollo key it searches the CRM's contacts. */
export async function searchProspects(f: ProspectFilters): Promise<{ ok: true; source: 'apollo' | 'crm'; total: number; rows: ProspectRow[] } | { ok: false; error: string }> {
  try {
    await requireRole(can.operate);
    const db = await createClient();
    if (process.env.APOLLO_API_KEY) {
      const apollo = new ApolloProvider({ db: createAdminClient() });
      const r = await apollo.searchPeople({ titles: f.titles, locations: f.locations, employeeRanges: f.employees ? [f.employees] : undefined, keywords: f.industries.join(' ') || undefined, perPage: 25 });
      const status = await crmStatus(db, [...new Set(r.people.map((p) => p.organizationName ?? ''))].filter(Boolean));
      return {
        ok: true, source: 'apollo', total: r.total,
        rows: r.people.map((p) => { const s = status(p.organizationName ?? ''); return { key: p.id, source: 'apollo' as const, apolloId: p.id, personId: null, accountId: s.accountId, name: `${p.firstName} ${p.lastNameObfuscated ?? ''}`.trim(), title: p.title, company: p.organizationName ?? '', size: null, location: null, crm: s.status, email: p.hasEmail ? 'hidden until enriched' : 'no email on file' }; }),
      };
    }
    const [lo, hi] = RANGE[f.employees] ?? [0, 1e9];
    const titleOr = f.titles.map((t) => `title.ilike.%${t.replace(/[,()%]/g, '')}%`).join(',');
    let q = db.from('people').select('id, full_name, title, email, email_status, account_id, accounts!inner(id, name, employees, country, region, industry, lifecycle, domain, account_locks(lock_type, until))').eq('status', 'active').gte('accounts.employees', lo).lte('accounts.employees', hi).limit(40);
    if (titleOr) q = q.or(titleOr);
    if (f.industries.length) q = q.in('accounts.industry', f.industries);
    if (f.locations.length) q = q.in('accounts.country', f.locations);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    const status = await crmStatus(db, [...new Set((data ?? []).map((p) => (p.accounts as unknown as { name: string }).name))]);
    return {
      ok: true, source: 'crm', total: data?.length ?? 0,
      rows: (data ?? []).map((p) => {
        const a = p.accounts as unknown as { id: string; name: string; employees: number | null; country: string | null; region: string | null };
        const s = status(a.name);
        return { key: p.id, source: 'crm' as const, apolloId: null, personId: p.id, accountId: a.id, name: p.full_name, title: p.title, company: a.name, size: a.employees, location: a.region ?? a.country, crm: s.status, email: p.email ? `${p.email} (${p.email_status})` : 'no email' };
      }),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Adds selected people to a campaign. Apollo rows are enriched for work email only (1 credit each; never phone). */
export async function addProspects(campaignId: string, rows: ProspectRow[]): Promise<{ ok: true; added: number; skipped: string[] } | { ok: false; error: string }> {
  try {
    const user = await requireRole(can.operate);
    const admin = createAdminClient();
    const skipped: string[] = [];
    let added = 0;
    for (const r of rows) {
      if (['Client', 'Partner lock', 'Do not contact', 'Excluded'].includes(r.crm)) { skipped.push(`${r.name} (${r.crm})`); continue; }
      let accountId = r.accountId;
      if (r.source === 'apollo' && r.apolloId) {
        const p = await new ApolloProvider({ db: admin, campaignId }).enrichPersonEmail(r.apolloId);
        if (!p?.organization?.primaryDomain) { skipped.push(`${r.name} (no company domain)`); continue; }
        const o = p.organization;
        const { data: acc } = await admin.from('accounts').upsert({ name: o.name, domain: o.primaryDomain!, industry: o.industry, employees: o.employees, country: o.country, region: /united states/i.test(o.country ?? '') ? 'US' : o.country, technologies: o.technologies, source: 'apollo', lifecycle: 'Target' }, { onConflict: 'domain', ignoreDuplicates: false }).select('id').single();
        accountId = acc?.id ?? null;
        if (accountId) await admin.from('people').upsert({ account_id: accountId, full_name: p.name, title: p.title, seniority: p.seniority, email: p.email, email_status: mapEmailStatus(p.emailStatus), committee_role: committeeRoleFor(p.title), status: 'active', apollo_id: p.id, enriched_at: new Date().toISOString() }, { onConflict: 'apollo_id' });
      }
      if (!accountId) { skipped.push(r.name); continue; }
      await admin.from('campaign_accounts').upsert({ campaign_id: campaignId, account_id: accountId, status: 'queued', stage_reached: -1 }, { onConflict: 'campaign_id,account_id', ignoreDuplicates: true });
      added++;
    }
    await admin.from('events').insert({ actor: user.id, kind: 'campaign.accounts_added', ref_table: 'campaigns', ref_id: campaignId, data: { added, skipped: skipped.length, source: 'prospect_search' } });
    revalidatePath(`/outbound/${campaignId}`);
    return { ok: true, added, skipped };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
