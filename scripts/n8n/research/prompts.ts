import type { QueueAccount, ResearchConfig } from '@/lib/integrations/n8n/contract';
import type { Scrub } from '@/lib/integrations/n8n/scrub';
import type { ResearchOutput, DraftOutput } from './schemas';

/**
 * Prompt assembly (PHASE_CLAUDE_RESEARCH.md section 4). Every system prompt and user prompt is passed through `scrub`
 * as the last step, so no vendor term reaches a model whatever path the text took. System prompts come from the n8n
 * config (owned by the owner); this file only adds the account facts, the contact and the JSON shape to return.
 */
export type Prompt = { system: string; prompt: string };
export type Contact = ResearchOutput['contacts'][number];

const line = (label: string, v: unknown) => (v === null || v === undefined || v === '' ? null : `${label}: ${v}`);
const lines = (xs: (string | null)[]) => xs.filter(Boolean).join('\n');

export function accountFacts(a: QueueAccount): string {
  return lines([
    line('Company', a.company), line('Website', a.domain), line('Industry', a.industry), line('Employees', a.employees), line('Revenue', a.revenue),
    line('Country', a.country), line('What the outside partner runs for them', a.whatVendorRuns),
    line('How sure we are of that relationship', a.relationshipConfidence), line('Why', a.confidenceReason),
  ]);
}

/** Variant question with {platform} filled in (config.variantQuestions[abVariant]). */
export const variantQuestion = (config: ResearchConfig, variant: 'A' | 'B', platformName: string) => config.variantQuestions[variant].replaceAll('{platform}', platformName);

/** Proof line for the contact's role (config.proofLines[config.proofByRole[roleType]]). */
export function proofLineFor(config: ResearchConfig, roleType: string): string {
  const kind = config.proofByRole[roleType.trim().toUpperCase()];
  if (!kind) throw new Error(`no proof line for role type ${roleType}`);
  return config.proofLines[kind];
}

export function researchPrompt(a: QueueAccount, config: ResearchConfig, maxContacts: number, scrub: Scrub): Prompt {
  const leaders = a.leaders.map((l) => `- apolloId ${l.apolloId}: ${[l.firstName, l.lastNameHint].filter(Boolean).join(' ')}, ${l.title || 'title unknown'}`).join('\n');
  const prompt = `${accountFacts(a)}

Leaders (choose contacts only from this list, by apolloId):
${leaders || '- none'}

Return JSON with these fields:
- platformName: the custom software platform the outside partner builds or runs for them, named as the company or its users would name it (never the partner)
- platformDescription: one or two sentences on what it does
- platformUsers: who uses it (customers, dealers, staff...)
- inHouseEngineering: what you can tell about their own engineering team
- companyNews: recent company news worth a mention, with dates where known
- sources: the URLs you used
- contacts: up to ${maxContacts} of the leaders above, each { apolloId, roleType (one of ${Object.keys(config.proofByRole).join(', ')}), roleAngle (why this role would care), hook (one specific, verifiable fact for the opening line), hookSource (its URL, or ""), hookIsPersonal (true if the hook is about the person, false if about the company) }`;
  return { system: scrub(config.briefSystem), prompt: scrub(prompt) };
}

export type ContactContext = {
  account: QueueAccount;
  research: Omit<ResearchOutput, 'contacts'>;
  contact: Contact;
  leaderTitle: string;
  firstName: string;
  proofLine: string;
  variantQuestion: string;
};

function contactBlock(c: ContactContext, config: ResearchConfig): string {
  const L = config.limits;
  return `${accountFacts(c.account)}

Research:
${lines([line('Platform', c.research.platformName), line('What it does', c.research.platformDescription), line('Users', c.research.platformUsers), line('In-house engineering', c.research.inHouseEngineering), line('Company news', c.research.companyNews)])}

Contact:
${lines([line('First name', c.firstName), line('Title', c.leaderTitle), line('Role type', c.contact.roleType), line('Role angle', c.contact.roleAngle), line('Hook', c.contact.hook), line('Hook is about the person', c.contact.hookIsPersonal ? 'yes' : 'no')])}

Variant: ${c.account.abVariant}
Proof line (put it in email 1 exactly as written): ${c.proofLine}
Variant question (put it in email 1 exactly as written): ${c.variantQuestion}
Limits: email 1 at most ${L.email1MaxWords} words, email 2 at most ${L.email2MaxWords} words, email 3 at most ${L.email3MaxWords} words, LinkedIn 1 at most ${L.linkedin1MaxChars} characters, LinkedIn 2 at most ${L.linkedin2MaxWords} words.
Plain text only (no markdown, no HTML). No links or web addresses in email 1.
${config.bannedPhrases.length ? `Never use: ${config.bannedPhrases.map((b) => `"${b}"`).join(', ')}.` : ''}
${config.cadence ? `Cadence: ${JSON.stringify(config.cadence)}` : ''}`.trim();
}

const DRAFT_SHAPE = `Return JSON: { email1: {subject, body}, email2: {subject, body}, email3: {subject, body}, linkedin1, linkedin2, draftBasis (one or two sentences on what the sequence rests on) }`;

export function writerPrompt(c: ContactContext, config: ResearchConfig, scrub: Scrub): Prompt {
  return { system: scrub(config.draftSystem), prompt: scrub(`${contactBlock(c, config)}\n\n${DRAFT_SHAPE}`) };
}

export function criticPrompt(c: ContactContext, config: ResearchConfig, draft: DraftOutput, lintIssues: readonly string[], scrub: Scrub): Prompt {
  const failures = lintIssues.length ? lintIssues.map((i) => `- ${i}`).join('\n') : '- none found by the rule check';
  return {
    system: scrub(config.criticSystem),
    prompt: scrub(`${contactBlock(c, config)}\n\nDraft to review:\n${JSON.stringify(draft, null, 2)}\n\nRule check failures:\n${failures}\n\n${DRAFT_SHAPE}`),
  };
}
