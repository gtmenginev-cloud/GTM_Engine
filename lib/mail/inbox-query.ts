/** Pure helpers for the email chat: no network, no environment, so they are unit tested directly. */
export type InboxMail = { id: string; from: string; subject: string; receivedAt: string; text: string };

export const DEFAULT_CHAT_LABEL = 'gtm-test';

type ChatEnv = Record<string, string | undefined>; // EMAIL_CHAT_ENABLED, EMAIL_CHAT_USERS, PASSWORD_LOGIN
/**
 * Who may use the email chat (DECISIONS D43). Off unless EMAIL_CHAT_ENABLED=true. With EMAIL_CHAT_USERS set
 * (comma-separated emails), only those accounts. Without a list, off while the shared demo accounts are on
 * (PASSWORD_LOGIN=true): anyone with that shared password would otherwise read the test mailbox and spend quota.
 * The caller still checks the operate role.
 */
export function emailChatAllowed(env: ChatEnv, email: string | null | undefined) {
  if (env.EMAIL_CHAT_ENABLED !== 'true') return false;
  const users = (env.EMAIL_CHAT_USERS ?? '').split(',').map((u) => u.trim().toLowerCase()).filter(Boolean);
  if (users.length) return !!email && users.includes(email.trim().toLowerCase());
  return env.PASSWORD_LOGIN !== 'true';
}

export const MAX_MAILS = 10;
export const MAX_CHARS_PER_MAIL = 2000;

/**
 * The Gmail label the chat reads. Only labelled mail is ever read (DECISIONS D43). The name is validated so an
 * odd setting fails loudly instead of matching something unexpected.
 */
export function chatLabelName(label: string | undefined) {
  const l = label?.trim() || DEFAULT_CHAT_LABEL;
  if (!/^[A-Za-z0-9][A-Za-z0-9_/-]*$/.test(l)) throw new Error('GMAIL_CHAT_LABEL may contain only letters, numbers, "-", "_" and "/".');
  return l;
}

/** Exact, case-sensitive name match: a label called "gtm test" or "GTM-TEST" is not the test label. */
export function findLabelId(labels: { id: string; name: string }[], name: string) {
  return labels.find((l) => l.name === name)?.id ?? null;
}

export type MailScope = { scope: 'label' | 'inbox'; label: string; reason?: string };
/**
 * Which mail Ask reads (DECISIONS D46). `label` (default): only the synthetic test label. `inbox`: the newest INBOX
 * messages, allowed only with GEMINI_PAID=true, because the Gemini free tier may use prompts to improve Google products
 * and they may be read by human reviewers. GEMINI_PAID is a declaration by whoever sets it; the code cannot verify
 * billing. Without it Ask falls back to the label and says why.
 */
export function resolveMailScope(env: ChatEnv): MailScope {
  const label = chatLabelName(env.GMAIL_CHAT_LABEL);
  const want = (env.GMAIL_CHAT_SCOPE ?? 'label').trim().toLowerCase() || 'label';
  if (want === 'inbox') {
    if (env.GEMINI_PAID === 'true') return { scope: 'inbox', label };
    return { scope: 'label', label, reason: `Inbox mode needs GEMINI_PAID=true (a billing-enabled Gemini project); showing the ${label} label only.` };
  }
  if (want !== 'label') return { scope: 'label', label, reason: `GMAIL_CHAT_SCOPE must be "label" or "inbox"; showing the ${label} label only.` };
  return { scope: 'label', label };
}

/**
 * users.messages.list query (Gmail API reference, read 1 Dec 2026): labelIds must all match; includeSpamTrash=false
 * leaves SPAM and TRASH out; maxResults caps the ids returned. INBOX is a system label id.
 */
export function listParams(scope: 'label' | 'inbox', labelId: string, max = MAX_MAILS): URLSearchParams {
  return new URLSearchParams({ labelIds: scope === 'inbox' ? 'INBOX' : labelId, maxResults: String(max), includeSpamTrash: 'false' });
}

/** What the panel says about the mail it reads. */
export function scopeNotice(s: MailScope): string {
  if (s.scope === 'inbox') return 'Reads the newest inbox messages (no spam or trash). GEMINI_PAID=true declares a billing-enabled Gemini project; email text goes to Gemini only for questions and summaries, and is not stored.';
  return `${s.reason ? `${s.reason} ` : ''}Reads only emails with the ${s.label} label. Label synthetic data only: the Gemini free tier may use it to improve Google products.`;
}

/** What the assistant knows about the platform. Taken from the public README.md and docs/PRODUCT.md. */
export const PLATFORM_BRIEF =
  'GTM Engine is an AI-first go-to-market platform for Indexnine. Live, from the database: Outbound (campaigns, research, ' +
  'the 7 gates, sequences, manual LinkedIn and call tasks), the approval Inbox, the CRM (accounts, people, deals, activities, ' +
  'signals, referral records, data health), the Brain (offers, proof, ICPs, personas, competitors), the KPI funnel and the ' +
  'Home task queue. Static mockups with sample numbers (roadmap, D42): the Inbound engine (inbound leads, concierge), Content ' +
  'Studio (social and content posts) and the Referrals engine screen, plus the Content, Seller and Leadership Homes; their ' +
  'numbers on Home and in the sidebar are samples, not live data. A named human approves everything that leaves the company. ' +
  'The KPI is Campaign-to-Qualified-Outcome Conversion. Offers: Managed Engineering, New Product Build, AI-First Testing, ' +
  'OutSystems and Legacy Exit, SNAP Platform, AI Readiness Assessment, One-KPI AI Program, AI Agents and Data.';

