'use server';

import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { createAdminClient } from '@/lib/db/admin';
import { listChatMails } from '@/lib/mail/inbox';
import { CHAT_SYSTEM, chatPrompt, usedMails, type InboxMail } from '@/lib/mail/inbox-query';
import { GeminiProvider } from '@/lib/providers/llm/gemini';

type Result<T> = { ok: true; result: T } | { ok: false; error: string };
const schema = z.object({ answer: z.string(), used: z.array(z.string()) });

/** Latest labelled test emails. Reads Gmail only; no model call, so polling costs no Gemini quota. */
export async function loadChatMails(): Promise<Result<InboxMail[]>> {
  await requireRole(can.operate);
  try {
    return { ok: true, result: await listChatMails() };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Answers from the emails as they are now. It never sends anything and never changes data in Gmail. */
export async function askEmails(question: string): Promise<Result<{ answer: string; used: { id: string; subject: string }[] }>> {
  await requireRole(can.operate);
  try {
    const q = String(question).trim().slice(0, 500);
    if (!q) throw new Error('Ask a question.');
    const mails = await listChatMails();
    if (!mails.length) return { ok: true, result: { answer: 'There are no labelled test emails to read yet.', used: [] } };
    const llm = new GeminiProvider({ db: createAdminClient(), hardCap: true });
    const { data } = await llm.generateJson({ task: 'extract', label: 'email-chat', schema, system: CHAT_SYSTEM, prompt: chatPrompt(q, mails) });
    return { ok: true, result: { answer: data.answer, used: usedMails(data.used, mails).map((m) => ({ id: m.id, subject: m.subject || '(no subject)' })) } };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
