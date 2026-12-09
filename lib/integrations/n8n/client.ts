import type { z } from 'zod';
import {
  errorResponse, feedbackRequest, feedbackResponse, researchQueueResponse, researchResultRequest, researchResultResponse, runRequest, runResponse,
  statusResponse, vendorsRequest, vendorsResponse, RESEARCH_QUEUE_MAX, type FeedbackRequest, type ResearchResultRequest, type Stage,
} from './contract';

/**
 * GTM Engine -> n8n webhooks (PHASE_N8N_BRIDGE.md section 4.2; reply shapes confirmed by the owner on 9 Dec).
 * Base URL N8N_WEBHOOK_BASE_URL, header `X-GTM-Secret: N8N_WEBHOOK_SECRET`, JSON in and out, 15 s timeout.
 * Requests are validated before sending and replies after; every failure is a typed error with a message written
 * here (never the secret, never a request body). Callers must not block a page render on these calls.
 */
export const N8N_TIMEOUT_MS = 15_000;

export class N8nError extends Error {}
/** N8N_WEBHOOK_BASE_URL or N8N_WEBHOOK_SECRET is missing. */
export class N8nNotConfiguredError extends N8nError {
  constructor() {
    super('The n8n bridge is not configured (N8N_WEBHOOK_BASE_URL and N8N_WEBHOOK_SECRET).');
  }
}
export class N8nTimeoutError extends N8nError {
  constructor(path: string) {
    super(`n8n did not answer ${path} within ${N8N_TIMEOUT_MS / 1000} s`);
  }
}
/** Non-2xx. `detail` is n8n's own `{ error }` text for a 400 (bad input), capped; otherwise empty. */
export class N8nHttpError extends N8nError {
  constructor(public path: string, public status: number, public detail: string) {
    super(`n8n ${path} answered ${status}${detail ? `: ${detail}` : ''}`);
  }
}
/** 2xx with a body that does not match the contract. */
export class N8nBadResponseError extends N8nError {
  constructor(path: string) {
    super(`n8n ${path} answered with an unexpected shape`);
  }
}

type Env = Record<string, string | undefined>;
type Deps = { env?: Env; fetch?: typeof fetch; timeoutMs?: number };

export function n8nConfigured(env: Env = process.env) {
  return Boolean(env.N8N_WEBHOOK_BASE_URL?.trim() && env.N8N_WEBHOOK_SECRET?.trim());
}

export function n8nClient(deps: Deps = {}) {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? N8N_TIMEOUT_MS;

  async function call<S extends z.ZodType>(method: 'GET' | 'POST', path: string, body: unknown, schema: S): Promise<z.infer<S>> {
    const base = env.N8N_WEBHOOK_BASE_URL?.trim().replace(/\/+$/, '');
    const secret = env.N8N_WEBHOOK_SECRET?.trim();
    if (!base || !secret) throw new N8nNotConfiguredError();
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        headers: { 'X-GTM-Secret': secret, Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
    } catch (e) {
      if ((e as Error).name === 'TimeoutError' || (e as Error).name === 'AbortError') throw new N8nTimeoutError(path);
      throw new N8nError(`n8n ${path} could not be reached`);
    }
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const e = errorResponse.safeParse(json);
      throw new N8nHttpError(path, res.status, res.status === 400 && e.success ? e.data.error.slice(0, 300) : '');
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new N8nBadResponseError(path);
    return parsed.data;
  }

  return {
    /** POST /gtm/vendors: n8n stores them and starts stage 1a. */
    addVendors: (vendors: z.input<typeof vendorsRequest>['vendors']) => call('POST', '/gtm/vendors', vendorsRequest.parse({ vendors }), vendorsResponse),
    /** POST /gtm/run: returns at once; the stage runs in the background in n8n. */
    runStage: (stage: Stage) => call('POST', '/gtm/run', runRequest.parse({ stage }), runResponse),
    /** GET /gtm/status: pipeline counts per n8n table. */
    status: () => call('GET', '/gtm/status', undefined, statusResponse),
    /** POST /gtm/feedback: an approve / reject / sent / replied / bounced decision for one sequence. */
    feedback: (f: FeedbackRequest) => call('POST', '/gtm/feedback', feedbackRequest.parse(f), feedbackResponse),
    /**
     * GET /gtm/research-queue (PHASE_CLAUDE_RESEARCH.md 3.1). n8n marks the returned accounts Researching, so only the
     * local research worker calls this, and never on a dry run.
     */
    researchQueue: (limit: number) => {
      if (!Number.isInteger(limit) || limit < 1 || limit > RESEARCH_QUEUE_MAX) throw new N8nError(`limit must be 1 to ${RESEARCH_QUEUE_MAX}`);
      return call('GET', `/gtm/research-queue?limit=${limit}`, undefined, researchQueueResponse);
    },
    /** POST /gtm/research-result (3.2): n8n saves the brief, reveals emails with Apollo and stores the sequences. */
    postResearchResult: async (r: ResearchResultRequest) => call('POST', '/gtm/research-result', researchResultRequest.parse(r), researchResultResponse),
  };
}
export type N8nClient = ReturnType<typeof n8nClient>;
