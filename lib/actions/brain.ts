'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requireRole } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';

type R = { ok: true } | { ok: false; error: string };
const editor = (r: readonly string[]) => r.some((x) => ['admin', 'manager', 'content'].includes(x));

const proofInput = z.object({
  code: z.string().regex(/^PV-[A-B][1-8]-\d{2}$/, 'Code like PV-A4-05'), offerId: z.string().uuid(), resultText: z.string().min(5), metric: z.string().nullable(),
  baseline: z.string().nullable(), anonDescriptor: z.string().min(3), naming: z.enum(['named', 'anonymized', 'internal_only']), clientName: z.string().nullable(),
  sourceUrl: z.string().url(), expiresAt: z.string().nullable(),
});

export async function addProofItem(input: z.input<typeof proofInput>): Promise<R> {
  try {
    await requireRole(editor);
    const v = proofInput.parse(input);
    if (v.naming === 'named' && !v.clientName) throw new Error('A named proof item needs the client name and their written permission.');
    const db = await createClient();
    const { error } = await db.from('proof_items').insert({ code: v.code, offer_id: v.offerId, result_text: v.resultText, metric: v.metric, baseline: v.baseline, anon_descriptor: v.anonDescriptor, naming: v.naming, client_name: v.clientName, source_url: v.sourceUrl, expires_at: v.expiresAt, status: 'active', verified_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    revalidatePath('/brain');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Status or text change. The DB trigger sends every draft citing this item back through the guards. */
export async function updateProofItem(id: string, patch: { status?: 'active' | 'stale' | 'conflicted' | 'retired'; resultText?: string; metric?: string; expiresAt?: string | null }): Promise<R> {
  try {
    await requireRole(editor);
    const db = await createClient();
    const { error } = await db.from('proof_items').update({
      ...(patch.status ? { status: patch.status } : {}), ...(patch.resultText ? { result_text: patch.resultText } : {}), ...(patch.metric !== undefined ? { metric: patch.metric } : {}),
      ...(patch.expiresAt !== undefined ? { expires_at: patch.expiresAt } : {}), ...(patch.status === 'active' ? { verified_at: new Date().toISOString() } : {}),
    }).eq('id', id);
    if (error) throw new Error(error.message);
    revalidatePath('/brain');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
