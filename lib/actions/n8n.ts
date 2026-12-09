'use server';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { N8nError, n8nClient, n8nConfigured } from '@/lib/integrations/n8n/client';
import { issuePaths, runRequest, vendorsRequest, type N8nStatus } from '@/lib/integrations/n8n/contract';

/**
 * Vendor displacement panel (PHASE_N8N_BRIDGE.md section 7). Members may read the pipeline counts; only roles that
 * operate outbound (can.operate) may start a stage or add vendors. Server actions are public POST endpoints, so every
 * argument is validated here. The calls go to n8n with a 15 s timeout and are made from the panel after the page has
 * rendered, never during a render. Events carry counts and the stage only, never vendor names.
 */
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function fail(e: unknown, what: string): { ok: false; error: string } {
  unstable_rethrow(e); // the sign-in redirect from requireUser must reach Next
  if (e instanceof N8nError) return { ok: false, error: e.message }; // written in client.ts: no secret, no body
  if (e instanceof z.ZodError) return { ok: false, error: `Check the form: ${issuePaths(e)}` };
  if (e instanceof Error && e.message === 'You do not have permission to do this.') return { ok: false, error: e.message };
  console.error(`[n8n] ${what} failed: ${(e as Error)?.name ?? 'error'}`);
  return { ok: false, error: `${what} failed. Details are in the server log.` };
}

export async function loadN8nStatus(): Promise<Result<{ status: N8nStatus; fetchedAt: string }>> {
  try {
    await requireRole(can.isMember);
    if (!n8nConfigured()) return { ok: false, error: 'The n8n bridge is not configured (N8N_WEBHOOK_BASE_URL and N8N_WEBHOOK_SECRET).' };
    const status = await n8nClient().status();
    return { ok: true, status, fetchedAt: new Date().toISOString() };
  } catch (e) {
    return fail(e, 'Loading the n8n status');
  }
}

export async function runN8nStage(input: unknown): Promise<Result<{ stage: string }>> {
  try {
    const user = await requireRole(can.operate);
    const { stage } = runRequest.parse(input);
    const r = await n8nClient().runStage(stage);
    await createAdminClient().from('events').insert({ actor: user.id, kind: 'n8n.stage.started', data: { stage } });
    return { ok: true, stage: r.stage };
  } catch (e) {
    return fail(e, 'Starting the stage');
  }
}

export async function addN8nVendors(input: unknown): Promise<Result<{ accepted: number; skippedExisting: string[] }>> {
  try {
    const user = await requireRole(can.operate);
    const { vendors } = vendorsRequest.parse(input);
    const r = await n8nClient().addVendors(vendors);
    await createAdminClient().from('events').insert({ actor: user.id, kind: 'n8n.vendors.added', data: { sent: vendors.length, accepted: r.accepted, skipped: r.skippedExisting.length } });
    return { ok: true, accepted: r.accepted, skippedExisting: r.skippedExisting };
  } catch (e) {
    return fail(e, 'Adding vendors');
  }
}
