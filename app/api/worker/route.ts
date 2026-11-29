import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/db/admin';
import { drainJobs } from '@/lib/jobs/worker';

/**
 * Scheduled job runner (DECISIONS D2). Called by Vercel Cron (GET with `Authorization: Bearer $CRON_SECRET`)
 * or manually (POST with `x-worker-secret: $WORKER_SECRET`). Runs until a deadline below maxDuration.
 */
export const maxDuration = 60;
const DEADLINE_MS = 50_000;

function authorized(req: NextRequest) {
  const worker = process.env.WORKER_SECRET;
  const cron = process.env.CRON_SECRET;
  const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return Boolean((worker && req.headers.get('x-worker-secret') === worker) || (cron && bearer === cron) || (worker && bearer === worker));
}

async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const summary = await drainJobs(createAdminClient(), { deadlineMs: DEADLINE_MS });
  return NextResponse.json({ ok: true, ...summary });
}

export const GET = run;
export const POST = run;
