'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';

type R = { ok: true } | { ok: false; error: string };
const fail = (e: unknown): R => ({ ok: false, error: e instanceof Error ? e.message : String(e) });
const writer = (r: readonly string[]) => can.operate(r as never) || r.includes('seller');

export async function logActivity(accountId: string, kind: 'note' | 'meeting' | 'call', summary: string): Promise<R> {
  try {
    const user = await requireRole(writer);
    if (summary.trim().length < 2) throw new Error('Write something first.');
    const db = await createClient();
    const { error } = await db.from('activities').insert({ account_id: accountId, kind, direction: kind === 'note' ? 'internal' : 'out', summary, author: user.id, source_ref: 'manual' });
    if (error) throw new Error(error.message);
    revalidatePath(`/crm/accounts/${accountId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const dealInput = z.object({ accountId: z.string().uuid(), name: z.string().min(2), offerId: z.string().uuid().nullable(), valueUsd: z.number().nonnegative().nullable(), source: z.string(), campaignId: z.string().uuid().nullable() });
export async function createDeal(input: z.input<typeof dealInput>): Promise<R> {
  try {
    const user = await requireRole(writer);
    const v = dealInput.parse(input);
    const db = await createClient();
    const { error } = await db.from('deals').insert({ account_id: v.accountId, name: v.name, offer_id: v.offerId, value_usd: v.valueUsd, source: v.source, campaign_id: v.campaignId, owner_user_id: user.id, stage: 'Qualified meeting' });
    if (error) throw new Error(error.message);
    revalidatePath(`/crm/accounts/${v.accountId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const STAGES = ['Qualified meeting', 'Discovery', 'Scoping', 'Proposal sent', 'Negotiation', 'Won', 'Lost'] as const;
const bantt = z.object({ budget: z.string().optional(), authority: z.string().optional(), need: z.string().optional(), timeline: z.string().optional(), technical: z.string().optional() });

/** BANTT is required to leave Discovery (PRODUCT.md "CRM"). */
export async function updateDeal(dealId: string, patch: { stage?: (typeof STAGES)[number]; bantt?: z.input<typeof bantt>; nextStep?: string }): Promise<R> {
  try {
    await requireRole(writer);
    const db = await createClient();
    const { data: d } = await db.from('deals').select('stage, bantt, account_id').eq('id', dealId).single();
    if (!d) throw new Error('Deal not found or not yours');
    const merged: Record<string, string | undefined> = { ...(d.bantt as Record<string, string>), ...(patch.bantt ? bantt.parse(patch.bantt) : {}) };
    if (patch.stage) {
      const from = STAGES.indexOf(d.stage as (typeof STAGES)[number]);
      const to = STAGES.indexOf(patch.stage);
      const missing = ['budget', 'authority', 'need', 'timeline', 'technical'].filter((k) => !merged[k]?.trim());
      if (to > STAGES.indexOf('Discovery') && patch.stage !== 'Lost' && from <= STAGES.indexOf('Discovery') && missing.length) throw new Error(`BANTT is required to leave Discovery. Missing: ${missing.join(', ')}`);
    }
    const { error } = await db.from('deals').update({ ...(patch.stage ? { stage: patch.stage } : {}), bantt: merged, ...(patch.nextStep !== undefined ? { next_step: patch.nextStep } : {}) }).eq('id', dealId);
    if (error) throw new Error(error.message);
    revalidatePath(`/crm/accounts/${d.account_id}`);
    revalidatePath('/crm/deals');
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const accountInput = z.object({ name: z.string().min(2), domain: z.string().min(3), industry: z.string().nullable(), employees: z.number().int().positive().nullable(), country: z.string().nullable() });
export async function createAccount(input: z.input<typeof accountInput>): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await requireRole(can.operate);
    const v = accountInput.parse(input);
    const domain = v.domain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    const db = await createClient();
    const us = /united states|^us$|usa/i.test(v.country ?? '');
    const { data, error } = await db.from('accounts').insert({ name: v.name, domain, industry: v.industry, employees: v.employees, country: v.country, region: us ? 'US' : v.country, source: 'Manual', lifecycle: 'Target' }).select('id').single();
    if (error) throw new Error(error.message.includes('duplicate') ? `An account with domain ${domain} already exists.` : error.message);
    revalidatePath('/crm/accounts');
    return { ok: true, id: data.id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
