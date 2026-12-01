import 'server-only';
import { z } from 'zod';
import { can } from '@/lib/auth/roles';
import { getMailBodies, listMailMeta } from '@/lib/mail/inbox';
import { DRAFT_SYSTEM, campaignChoices, draftOutput, resolveRecipient, type ListedMail } from '../drafts';
import { mailAccess } from './gmail';
import { ToolInputError, type AskCtx, type AskSource, type AskTool } from './types';

/**
 * Drafts source (DECISIONS D51): `propose_email_draft` writes a proposal for the panel's draft card. It stores nothing
 * and sends nothing; only the person's click (lib/actions/ask-drafts.ts) creates the Inbox draft. Operators only, as
 * for the MCP create_draft tool. The model can name a recipient only by person_id or reply_to_email_id.
 */
const listFor = (ctx: AskCtx): (() => Promise<ListedMail[]>) | null => (mailAccess(ctx) ? () => listMailMeta(ctx.env).then((r) => r.mails) : null);

const propose: AskTool = {
  name: 'propose_email_draft',
  description:
    'Propose an email draft for the user to review. It is shown as a card; nothing is created or sent, and only the user can add it to the Inbox for approval. ' +
    'Recipient: person_id of a CRM person, or reply_to_email_id of an email from list_emails (its sender must be a CRM person). Give the purpose and the facts to use.',
  input: z.object({
    person_id: z.string().uuid().optional().describe('A CRM person id from search_people or get_account.'),
    reply_to_email_id: z.string().regex(/^[A-Za-z0-9]{1,64}$/).optional().describe('The id of an email from list_emails, to reply to its sender.'),
    campaign_id: z.string().uuid().optional().describe('Campaign id, if known.'),
    purpose: z.string().trim().min(3).max(300).describe('What the email should achieve.'),
    key_points: z.array(z.string().trim().min(2).max(300)).max(6).default([]).describe('Facts from tool results to use; nothing else may be claimed.'),
  }) as unknown as AskTool['input'],
  run: async (ctx, i) => {
    if (!ctx.draftLLM || !ctx.proposeDraft) throw new ToolInputError('Drafting is not available here.');
    const { recipient, replyTo } = await resolveRecipient(ctx.db, listFor(ctx), { personId: i.person_id as string | undefined, replyToEmailId: i.reply_to_email_id as string | undefined });
    const choices = await campaignChoices(ctx.db, recipient.accountId);
    const wanted = i.campaign_id as string | undefined;
    if (wanted && !choices.options.some((c) => c.id === wanted)) throw new ToolInputError('That campaign is not one you can see. Leave campaign_id out to let the user pick.');
    const replyText = replyTo ? (await getMailBodies([replyTo.id], ctx.env))[0]?.text ?? '' : '';
    const facts = {
      recipient: { first_name: recipient.name.split(' ')[0], title: recipient.title, company: recipient.accountName },
      purpose: i.purpose,
      key_points: i.key_points,
      ...(replyTo ? { replying_to: { subject: replyTo.subject, text: replyText } } : {}),
    };
    const { data } = await ctx.draftLLM().generateJson({ task: 'draft', label: 'ask-draft', schema: draftOutput, system: DRAFT_SYSTEM, prompt: `Write the email (JSON data):\n${JSON.stringify(facts)}` });
    const n = ctx.proposeDraft({
      personId: recipient.personId,
      recipientLabel: `${recipient.name}${recipient.title ? `, ${recipient.title}` : ''} · ${recipient.accountName} <${recipient.email}>`,
      replyTo,
      campaignId: wanted ?? choices.defaultId,
      campaigns: choices.options,
      subject: data.subject,
      body: data.body,
      reason: String(i.purpose),
    });
    return [{ kind: 'record', id: `draft:${n}`, label: `Draft to ${recipient.name}`, names: [], data: { proposed: true, to: recipient.name, company: recipient.accountName, subject: data.subject, note: 'Shown to the user as a draft card. Nothing was created or sent; the user decides whether to add it to the Inbox for approval.' } }];
  },
};

export const draftsSource: AskSource = {
  name: 'drafts',
  about: 'Drafting: propose_email_draft writes a draft for the user to review (never created, sent or approved by Ask).',
  access: (ctx) => can.operate(ctx.user.roles),
  tools: [propose],
  unavailableNote: 'Drafting is unavailable right now.',
};
