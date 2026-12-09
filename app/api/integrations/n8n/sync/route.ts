import type { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/db/admin';
import { readCapped, sameSecret } from '@/lib/integrations/n8n/http';
import { MAX_BODY_BYTES, issuePaths, syncRequest, type SyncResponse } from '@/lib/integrations/n8n/contract';
import { syncBatch } from '@/lib/integrations/n8n/sync';

/**
 * n8n -> GTM Engine sync (PHASE_N8N_BRIDGE.md section 4.1). Auth: `Authorization: Bearer <N8N_INGEST_SECRET>`,
 * compared in constant time. Missing env 503, wrong token 401, body over 1 MB 413, bad JSON or envelope 400.
 * Each item gets its own result; one bad item never fails the batch. Bodies are never logged (counts only).
 * Public in proxy.ts (no session); this bearer check is the only way in.
 */
export const maxDuration = 60;

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(req: NextRequest) {
  const secret = process.env.N8N_INGEST_SECRET;
  if (!secret) return json({ error: 'bridge not configured' }, 503);
  const m = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get('authorization') ?? '');
  if (!m || !sameSecret(m[1], secret)) return json({ error: 'unauthorized' }, 401);

  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return json({ error: 'body too large (max 1 MB)' }, 413);
  const text = await readCapped(req, MAX_BODY_BYTES);
  if (text === null) return json({ error: 'body too large (max 1 MB)' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  const env = syncRequest.safeParse(body);
  if (!env.success) return json({ error: `invalid request: ${issuePaths(env.error)}` }, 400);

  const results = await syncBatch(createAdminClient(), env.data.items);
  const count = (s: string) => results.filter((r) => r.status === s).length;
  console.info(`[n8n.sync] items=${results.length} created=${count('created')} duplicate=${count('duplicate')} rejected=${count('rejected')}`);
  return json({ results } satisfies SyncResponse);
}
