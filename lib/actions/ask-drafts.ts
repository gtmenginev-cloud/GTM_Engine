'use server';

import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { can } from '@/lib/auth/roles';
import { requireRole } from '@/lib/auth/session';
import { DraftError, createDraftFromProposal, createDraftInput, dayStart, draftCap } from '@/lib/ask/drafts';
import { readDb } from '@/lib/ask/read-db';
import { mailAccess } from '@/lib/ask/sources/gmail';
import { createAdminClient } from '@/lib/db/admin';
import { createClient } from '@/lib/db/server';
import { storeExternalDraft } from '@/lib/drafts/store';
import { listMailMeta } from '@/lib/mail/inbox';
import { inboxItemPath } from '@/lib/routes';
import type { z } from 'zod';

/**
 * The click on "Send to Inbox for approval" on an Ask draft card (DECISIONS D51). The only Ask path that writes, and
 * it writes only through the existing drafting pipeline (storeExternalDraft: artifact, version, citations, draft-time
 * guards, pending approval for the campaign owner) plus one ask.draft.created event. It never sends, approves or edits:
 * the normal Inbox approval (guards again) and the send executor (guards again, test mailbox) are unchanged.
 */
type Result = { ok: true; artifactId: string; href: string; recipient: string; guardsRun: number; guardsFailed: string[]; remainingToday: number } | { ok: false; error: string };

export async function createAskDraft(input: z.input<typeof createDraftInput>): Promise<Result> {
  try {
    const user = await requireRole(can.operate);
    const admin = createAdminClient();
    const ctx = { user: { id: user.id, email: user.email, roles: user.roles }, env: process.env };
    const r = await createDraftFromProposal(input, {
      db: readDb(await createClient()), // recipient and campaign are re-read with the user's own permissions
      listMails: mailAccess(ctx) ? () => listMailMeta(process.env).then((m) => m.mails) : null,
      cap: draftCap(process.env),
      countToday: async () => {
        const { count, error } = await admin.from('events').select('id', { count: 'exact', head: true }).eq('kind', 'ask.draft.created').eq('actor', user.id).gte('at', dayStart());
        if (error) throw new Error(error.message);
        return count ?? 0;
      },
      recentPending: async (personId) => {
        const { data } = await admin.from('artifacts').select('id').eq('person_id', personId).eq('author_user_id', user.id).eq('status', 'pending_approval').like('cohort', '%(Ask)').gte('created_at', new Date(Date.now() - 10 * 60_000).toISOString()).limit(1);
        return data?.[0]?.id ?? null;
      },
      store: (a) => storeExternalDraft(admin, { ...a, angle: 'Ask draft', claims: [], authorKind: 'user', authorUserId: user.id, cohortLabel: '(Ask)' }),
      record: async (d) => {
        const { error } = await admin.from('events').insert({ actor: user.id, kind: 'ask.draft.created', ref_table: 'artifacts', ref_id: d.artifactId, data: { person_id: d.personId, campaign_id: d.campaignId, reply_to_email: d.replyTo, reason: d.reason } });
        if (error) throw new Error(error.message);
      },
    });
    revalidatePath('/inbox');
    return { ok: true, artifactId: r.artifactId, href: inboxItemPath(r.artifactId), recipient: r.recipient, guardsRun: r.guardsRun, guardsFailed: r.guardsFailed, remainingToday: r.remainingToday };
  } catch (e) {
    unstable_rethrow(e);
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof DraftError || msg === 'You do not have permission to do this.') return { ok: false, error: msg };
    console.error('[ask] draft creation failed:', msg);
    return { ok: false, error: 'The draft could not be added to the Inbox. Details are in the server log.' };
  }
}
