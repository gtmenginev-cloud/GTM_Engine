import type { z } from 'zod';
import type { Role } from '@/lib/auth/roles';
import type { ReadDb } from '../read-db';

/**
 * Ask source registry (DECISIONS D45). A source is one place Ask can read from: the platform database, Gmail, and
 * later other tools the team uses. Each source exports read-only tools plus an access check; `lib/actions/ask.ts`
 * only iterates the registry, so a new connector is one file in this folder and one line in `index.ts`.
 */
export type Env = Record<string, string | undefined>;

export type AskCtx = {
  user: { id: string; email: string; roles: readonly Role[] };
  /** The user's own client behind the read-only facade: RLS applies, writes are impossible. */
  db: ReadDb;
  env: Env;
  /** The screen the user is on, e.g. /crm/accounts/<id>. */
  path: string;
};

/** One thing a tool returned. `data` goes to the model; `label` and `href` become the source chip. */
export type SourceItem = {
  kind: 'record' | 'email';
  id: string;
  label: string;
  href?: string;
  data: Record<string, unknown>;
};

export type AskTool = {
  /** Letters, digits and underscores (a Gemini function name rule). */
  name: string;
  description: string;
  /** Arguments are validated with this before `run`. List tools carry `limit` with max 25. */
  input: z.ZodObject<z.ZodRawShape>;
  /** Extra per-tool check on top of the source's access check, e.g. jobs status for operators only. */
  allowed?: (ctx: AskCtx) => boolean;
  /** Read only. Throw SourceUnavailableError when the backing service is down. */
  run: (ctx: AskCtx, input: Record<string, unknown>) => Promise<SourceItem[]>;
};

/** A new item for the update poll and the panel list. Never sent to a model by the poll. */
export type UpdateItem = { id: string; title: string; subtitle: string; at: string; text?: string };

export type AskSource = {
  name: string;
  /** One line for the system prompt, describing what the tools of this source can read. */
  about: string;
  access: (ctx: AskCtx) => boolean;
  tools: AskTool[];
  /** Shown under the answer (written by the server, not the model) when a tool of this source was unavailable. */
  unavailableNote: string;
  /** Read-only check for new items, for the 30 s poll. No model call. */
  checkUpdates?: (ctx: AskCtx) => Promise<UpdateItem[]>;
  /** Items to summarise by id (the automatic new-mail summary). Ids can only narrow the source's own list. */
  summaryItems?: (ctx: AskCtx, ids: string[]) => Promise<SourceItem[]>;
};

/** The backing service failed. The message is logged on the server only; the model and user get a fixed text. */
export class SourceUnavailableError extends Error {}
