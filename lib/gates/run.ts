import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { loadEffectiveRecipe } from '@/lib/research/load';
import type { EffectiveRecipe } from '@/lib/research/schema';
import { runGates, type GateFacts, type GateResult } from './gates';

export async function loadDeliverability(db: SupabaseClient, mailboxId: string | null): Promise<GateFacts['deliverability']> {
  const { data: st } = await db.from('system_state').select('kill_switch').single();
  if (!mailboxId) return { killSwitch: Boolean(st?.kill_switch), sentToday: 0, dailyCap: 0, bounceRate: 0, bounceThreshold: 0.05, mailboxActive: false };
  const { data: mb } = await db.from('mailboxes').select('daily_cap, bounce_threshold, status').eq('id', mailboxId).single();
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const since30 = new Date(Date.now() - 30 * 864e5).toISOString();
  const [{ count: sentToday }, { data: recent }] = await Promise.all([
    db.from('touches').select('id', { count: 'exact', head: true }).eq('mailbox_id', mailboxId).eq('status', 'sent').gte('sent_at', dayStart.toISOString()),
    db.from('touches').select('status').eq('mailbox_id', mailboxId).in('status', ['sent', 'bounced']).gte('created_at', since30),
  ]);
  const sent = (recent ?? []).length;
  const bounced = (recent ?? []).filter((t) => t.status === 'bounced').length;
  return {
    killSwitch: Boolean(st?.kill_switch), sentToday: sentToday ?? 0, dailyCap: mb?.daily_cap ?? 0,
    bounceRate: sent >= 10 ? bounced / sent : 0, bounceThreshold: Number(mb?.bounce_threshold ?? 0.05), mailboxActive: mb?.status === 'active',
  };
}

export async function loadGateFacts(db: SupabaseClient, campaignId: string, accountId: string, ctx?: { recipe: EffectiveRecipe; mailboxId: string | null }): Promise<GateFacts> {
  let recipe = ctx?.recipe;
  let mailboxId = ctx?.mailboxId ?? null;
  if (!recipe) {
    const r = await loadEffectiveRecipe(db, campaignId);
    recipe = r.recipe;
    mailboxId = r.chain.campaign.sender_mailbox_id;
  }
  const { data: a } = await db.from('accounts').select('id, name, domain, parent_account_id, industry, employees, region, country, lifecycle, revenue_usd, revenue_source_kind').eq('id', accountId).single();
  if (!a) throw new Error('Account not found');
  const { data: kids } = await db.from('accounts').select('id').eq('parent_account_id', a.id);
  const family = [a.id, a.parent_account_id, ...(kids ?? []).map((k) => k.id)].filter(Boolean) as string[];
  const [{ data: locks }, { data: domSup }, { data: ca }, { data: answers }, { data: signals }, { data: people }, { data: art }] = await Promise.all([
    db.from('account_locks').select('account_id, lock_type, held_by, until').in('account_id', family),
    db.from('suppressions').select('reason, until').ilike('domain', a.domain),
    db.from('campaign_accounts').select('status, stage_reached, stop_reason').eq('campaign_id', campaignId).eq('account_id', accountId).maybeSingle(),
    db.from('research_answers').select('question_key, value, source_url, status, reviewed_by, overridden_by, confidence, campaign_id').eq('account_id', accountId),
    db.from('signals').select('detected_at, status, summary').eq('account_id', accountId),
    db.from('people').select('id, committee_role, status, email, email_status').eq('account_id', accountId),
    db.from('artifacts').select('id, current_version, status').eq('account_id', accountId).eq('campaign_id', campaignId).eq('kind', 'email').order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  const emails = (people ?? []).map((p) => p.email?.toLowerCase()).filter(Boolean) as string[];
  const { data: sup } = emails.length ? await db.from('suppressions').select('email, until').in('email', emails) : { data: [] as { email: string; until: string | null }[] };
  const activeSup = new Set((sup ?? []).filter((s) => !s.until || new Date(s.until) > new Date()).map((s) => s.email.toLowerCase()));
  let draft: GateFacts['draft'] = null;
  if (art) {
    const { data: v } = await db.from('artifact_versions').select('id').eq('artifact_id', art.id).eq('version', art.current_version).single();
    const { data: g } = v ? await db.from('guard_runs').select('guard, result, detail, phase').eq('artifact_version_id', v.id) : { data: [] as { guard: string; result: string; detail: string | null; phase: string }[] };
    draft = { exists: true, guardFailures: (g ?? []).filter((x) => x.result === 'fail').map((x) => `${x.guard}: ${x.detail ?? 'failed'}`) };
  }
  // Prefer this campaign's answer per key.
  const byKey = new Map<string, NonNullable<typeof answers>[number]>();
  for (const r of (answers ?? []).sort((x, y) => Number(x.campaign_id === campaignId) - Number(y.campaign_id === campaignId))) byKey.set(r.question_key, r);
  return {
    account: { name: a.name, domain: a.domain, industry: a.industry, employees: a.employees, country: a.country, region: a.region, lifecycle: a.lifecycle, revenueUsd: a.revenue_usd, revenueSourceKind: a.revenue_source_kind },
    locks: (locks ?? []).map((l) => ({ lockType: l.lock_type, heldBy: l.held_by, until: l.until, viaFamily: l.account_id !== a.id })),
    domainSuppressed: (domSup ?? []).find((s) => !s.until || new Date(s.until) > new Date()) ?? null,
    recipe,
    campaignAccount: ca ? { status: ca.status, stageReached: ca.stage_reached, stopReason: ca.stop_reason } : null,
    answers: [...byKey.values()].map((r) => ({ key: r.question_key, value: r.value, sourceUrl: r.source_url, status: r.status, reviewed: Boolean(r.reviewed_by || r.overridden_by), confidence: r.confidence })),
    signals: (signals ?? []).map((s) => ({ detectedAt: s.detected_at, status: s.status, summary: s.summary })),
    people: (people ?? []).map((p) => ({ id: p.id, committeeRole: p.committee_role, status: p.status, email: p.email, emailStatus: p.email_status, suppressed: Boolean(p.email && activeSup.has(p.email.toLowerCase())) })),
    draft,
    deliverability: await loadDeliverability(db, mailboxId),
  };
}

/** Runs the 7 gates and writes one gate_results row per gate. Emits kpi.icp_qualified the first time gates 1 to 3 pass. */
export async function runAndSaveGates(db: SupabaseClient, campaignId: string, accountId: string, ctx?: { recipe: EffectiveRecipe; mailboxId: string | null }): Promise<GateResult[]> {
  const facts = await loadGateFacts(db, campaignId, accountId, ctx);
  const results = runGates(facts);
  const at = new Date().toISOString();
  const { error } = await db.from('gate_results').insert(results.map((r) => ({ campaign_id: campaignId, account_id: accountId, gate: r.gate, result: r.result, reason: r.reason, run_at: at })));
  if (error) throw new Error(`gate_results insert failed: ${error.message}`);
  if (results.slice(0, 3).every((r) => r.result === 'pass')) {
    const { count } = await db.from('events').select('id', { count: 'exact', head: true }).eq('kind', 'kpi.icp_qualified').eq('ref_id', accountId).contains('data', { campaign_id: campaignId });
    if (!count) await db.from('events').insert({ actor: 'agent', kind: 'kpi.icp_qualified', ref_table: 'accounts', ref_id: accountId, data: { campaign_id: campaignId } });
  }
  return results;
}
