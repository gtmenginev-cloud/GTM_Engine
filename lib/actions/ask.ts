'use server';

import { unstable_rethrow } from 'next/navigation';
import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { BudgetExceededError, JobsPausedError, KillSwitchError } from '@/lib/budget/check';
import { AskError, answerAsk, askInput, type AskAnswer, type AskInput } from '@/lib/ask/core';
import { readDb } from '@/lib/ask/read-db';
import { SOURCES } from '@/lib/ask/sources';
import type { AskCtx, UpdateItem } from '@/lib/ask/sources/types';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { getLLM } from '@/lib/providers/llm';
import { LLMInvalidOutputError } from '@/lib/providers/llm/types';
import { MissingKeyError } from '@/lib/providers/meter';

/**
 * Ask: the one answering entry point for the Ask panel (DECISIONS D45). The model picks read-only tools from the
 * source registry (platform records through the user's RLS client; email only for operators allowed by
 * emailChatAllowed). It never sends, approves or changes anything; drafts stay in the Inbox for a named human.
 */
type Result<T> = { ok: true; result: T } | { ok: false; error: string };
export type { AskAnswer };
export type AskUpdates = { sources: { name: string; items: UpdateItem[]; error?: string }[] };

/** Errors whose messages are written by this codebase and contain no secrets or email content. */
const SAFE = [AskError, BudgetExceededError, KillSwitchError, JobsPausedError, MissingKeyError, LLMInvalidOutputError];
/** Our own Gmail configuration messages (lib/mail/gmail.ts, inbox.ts, inbox-query.ts): useful to the operator, no secrets. */
const OWN_PREFIXES = ['Gmail is not configured', 'The Gmail label', 'GMAIL_CHAT_LABEL'];

function fail(e: unknown, what: string): { ok: false; error: string } {
  unstable_rethrow(e); // the sign-in redirect from requireUser must reach Next, not become an error message
  const msg = e instanceof Error ? e.message : String(e);
  if (SAFE.some((C) => e instanceof C)) return { ok: false, error: msg };
  // Provider errors (for example a raw Gemini 503 body) may echo request details: log on the server, show a plain message.
  console.error(`[ask] ${what} failed:`, msg);
  return { ok: false, error: `${what} failed right now. Try again in a minute; details are in the server log.` };
}

async function context(path: string): Promise<AskCtx> {
  const user = await requireUser();
  if (!can.isMember(user.roles)) throw new AskError('Your account has no role yet. Ask an admin to add one.');
  return { user: { id: user.id, email: user.email, roles: user.roles }, db: readDb(await createClient()), env: process.env, path };
}

export async function ask(input: AskInput): Promise<Result<AskAnswer>> {
  try {
    const parsed = askInput.safeParse(input);
    if (!parsed.success) throw new AskError(parsed.error.issues[0]?.message ?? 'Invalid request.');
    const ctx = await context(parsed.data.path);
    const result = await answerAsk(parsed.data, {
      ctx,
      sources: SOURCES,
      // Budget checks run inside every model call; the meter writes with the service role (spend_ledger is admin-only).
      llm: () => getLLM({ db: createAdminClient(), hardCap: true }),
      log: (m) => console.error(m),
    });
    return { ok: true, result };
  } catch (e) {
    return fail(e, 'Ask');
  }
}

/**
 * Read-only check for new items (the 30 s poll). Never calls a model, so polling spends no model quota.
 * Each source the user may read and that supports updates is checked; one failing source does not hide the others.
 */
export async function checkAskUpdates(): Promise<Result<AskUpdates>> {
  try {
    const ctx = await context('/');
    const out: AskUpdates['sources'] = [];
    for (const s of SOURCES) {
      if (!s.checkUpdates || !s.access(ctx)) continue;
      try {
        out.push({ name: s.name, items: await s.checkUpdates(ctx) });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (OWN_PREFIXES.some((p) => msg.startsWith(p))) out.push({ name: s.name, items: [], error: msg });
        else {
          console.error(`[ask] update check for ${s.name} failed:`, msg);
          out.push({ name: s.name, items: [], error: `${s.unavailableNote.split(';')[0]}. Retrying.` });
        }
      }
    }
    return { ok: true, result: { sources: out } };
  } catch (e) {
    return fail(e, 'Checking for updates');
  }
}
