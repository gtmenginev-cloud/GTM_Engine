'use server';

import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { BudgetExceededError, JobsPausedError, KillSwitchError } from '@/lib/budget/check';
import { createAdminClient } from '@/lib/db/admin';
import { listChatMails } from '@/lib/mail/inbox';
import { CHAT_SYSTEM, MAX_MAILS, chatPrompt, emailChatAllowed, usedMails, type InboxMail } from '@/lib/mail/inbox-query';
import { MissingKeyError } from '@/lib/providers/meter';
import { GeminiProvider } from '@/lib/providers/llm/gemini';
import { LLMInvalidOutputError } from '@/lib/providers/llm/types';

type Result<T> = { ok: true; result: T } | { ok: false; error: string };
const schema = z.object({ answer: z.string(), used: z.array(z.string()) });
/** Server actions are public POST endpoints: arguments are checked here, not trusted from the panel. */
const input = z.object({
  question: z.string().trim().min(1, 'Ask a question.').max(500, 'Keep the question under 500 characters.'),
  onlyIds: z.array(z.string().regex(/^[A-Za-z0-9]{1,64}$/)).min(1).max(MAX_MAILS).optional(),
});

/** Errors whose messages are written by this codebase and contain no secrets or email content. */
class ChatError extends Error {}
const SAFE = [ChatError, BudgetExceededError, KillSwitchError, JobsPausedError, MissingKeyError, LLMInvalidOutputError];
const OWN_PREFIXES = ['Gmail is not configured', 'Gmail token refresh failed', 'Gmail read failed', 'The Gmail label', 'GMAIL_CHAT_LABEL'];

function fail(e: unknown, what: string): { ok: false; error: string } {
  const msg = e instanceof Error ? e.message : String(e);
  if (SAFE.some((C) => e instanceof C) || OWN_PREFIXES.some((p) => msg.startsWith(p))) return { ok: false, error: msg };
  // Provider errors (for example the Gemini SDK) may echo request details: log on the server, show a generic message.
  console.error(`[email-chat] ${what} failed:`, msg);
  return { ok: false, error: `${what} failed. Details are in the server log.` };
}

/** Role check plus the feature switch and allowlist (DECISIONS D43). Throws, so the panel shows its own error. */
async function allow() {
  const user = await requireRole(can.operate);
  if (!emailChatAllowed(process.env, user.email)) throw new Error('Email chat is not turned on for this account.');
}

/** Latest labelled test emails. Reads Gmail only; no model call, so polling costs no Gemini quota. */
export async function loadChatMails(): Promise<Result<InboxMail[]>> {
  await allow();
  try {
    return { ok: true, result: await listChatMails() };
  } catch (e) {
    return fail(e, 'Checking Gmail');
  }
}

/**
 * Answers from the emails as they are now. `onlyIds` narrows the answer to newly arrived mail for the automatic
 * summary; ids can only filter the labelled list, never fetch other mail. Never sends or changes anything in Gmail.
 */
export async function askEmails(question: string, onlyIds?: string[]): Promise<Result<{ answer: string; used: { id: string; subject: string }[] }>> {
  await allow();
  try {
    const parsed = input.safeParse({ question, onlyIds });
    if (!parsed.success) throw new ChatError(parsed.error.issues[0]?.message ?? 'Invalid request.');
    const { question: q, onlyIds: ids } = parsed.data;
    const all = await listChatMails();
    const mails = ids ? all.filter((m) => ids.includes(m.id)) : all;
    if (ids && !mails.length) throw new ChatError('Those emails are no longer in the labelled list.');
    const llm = new GeminiProvider({ db: createAdminClient(), hardCap: true });
    const { data } = await llm.generateJson({ task: 'extract', label: 'email-chat', schema, system: CHAT_SYSTEM, prompt: chatPrompt(q, mails) });
    return { ok: true, result: { answer: data.answer, used: usedMails(data.used, mails).map((m) => ({ id: m.id, subject: m.subject || '(no subject)' })) } };
  } catch (e) {
    return fail(e, 'Asking Gemini');
  }
}
