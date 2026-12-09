import { z } from 'zod';

/**
 * Contract between n8n and GTM Engine (docs/phases/PHASE_N8N_BRIDGE.md section 4, with the owner's 9 Dec reply
 * shapes for the n8n webhooks). Do not change it from this side: the n8n workflows are built against it.
 *
 * Rules: unknown keys are ignored (z.object strips them), every string is trimmed, an empty optional string counts as
 * missing, at most 20 items per call, body at most 1 MB. Items are validated one by one so one bad item never fails
 * the batch.
 */
export const N8N_SOURCE = 'n8n.vendor_displacement';
export const MAX_BODY_BYTES = 1_000_000;
export const MAX_ITEMS = 20;
export const MAX_VENDORS = 20;
export const STAGES = ['1a', '1b', '1c', '2', '3', 'sync'] as const;
export type Stage = (typeof STAGES)[number];
export const FEEDBACK_DECISIONS = ['approved', 'rejected', 'sent', 'replied', 'bounced'] as const;
export type FeedbackDecision = (typeof FEEDBACK_DECISIONS)[number];

/** '' and whitespace-only become undefined, so optional fields can be sent blank. */
const blankToUndef = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const str = (max: number) => z.string().trim().min(1).max(max);
const optStr = (max: number) => z.preprocess(blankToUndef, str(max).optional());
const optUrl = z.preprocess(blankToUndef, z.httpUrl().max(2000).optional());
const optInt = z.preprocess((v) => (typeof v === 'string' && v.trim() !== '' && /^\d[\d,]*$/.test(v.trim()) ? Number(v.replace(/,/g, '')) : blankToUndef(v)), z.number().int().min(0).max(10_000_000).optional());
const optBool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : blankToUndef(v)), z.boolean().optional());
const variant = z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(['A', 'B']));
const optVariant = z.preprocess(blankToUndef, variant.optional());

/** A bare domain: lower case, no scheme, no "www.", no path. */
export const domain = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '') : v),
  z.string().min(3).max(253).regex(/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/, 'Not a domain'),
);
const optDomain = z.preprocess(blankToUndef, domain.optional());

const email = z.object({ subject: str(200), body: str(5000) });

export const syncItem = z.object({
  sequenceKey: str(200),
  account: z.object({
    domain,
    company: str(200),
    employees: optInt,
    revenue: z.preprocess((v) => (typeof v === 'number' ? String(v) : blankToUndef(v)), str(40).optional()),
    industry: optStr(120),
    country: optStr(80),
    platformName: optStr(300),
    platformUsers: optStr(300),
    whatVendorRuns: optStr(500),
    inHouseEngineering: optStr(500),
    relationshipConfidence: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() || undefined : v), z.enum(['high', 'medium', 'low']).optional()),
    confidenceReason: optStr(1000),
    evidenceUrl: optUrl,
    brief: optStr(8000),
    briefSources: z.array(z.httpUrl().max(2000)).max(30).optional(),
    /** Which model researched the brief (PHASE_CLAUDE_RESEARCH.md section 5), as the research worker posted it. */
    researchModel: optStr(120),
    abVariant: optVariant,
  }),
  /** Internal only: stored as the incumbent_vendor research answer, never placed in a prompt or a draft. */
  vendor: z.object({ name: str(200), website: optDomain }),
  contact: z.object({
    apolloPersonId: str(120),
    fullName: str(200),
    firstName: optStr(100),
    title: optStr(200),
    roleType: optStr(40),
    email: z.preprocess((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v), z.email().max(320)),
    emailStatus: optStr(40),
    linkedinUrl: optUrl,
    roleAngle: optStr(1000),
    hook: optStr(1000),
    hookSource: optUrl,
    hookIsPersonal: optBool,
  }),
  sequence: z.object({
    variant,
    proofLine: optStr(500),
    email1: email,
    email2: email.optional(),
    email3: email.optional(),
    linkedin1: optStr(3000),
    linkedin2: optStr(3000),
    draftBasis: optStr(4000),
    lintIssues: z.preprocess((v) => (v == null ? undefined : v), z.string().trim().max(4000).optional()),
  }),
});
export type SyncItem = z.infer<typeof syncItem>;

/** The envelope. Items are checked one by one with `syncItem`, after this passes. */
export const syncRequest = z.object({
  source: z.literal(N8N_SOURCE),
  version: z.literal(1),
  items: z.array(z.unknown()).min(1).max(MAX_ITEMS, `At most ${MAX_ITEMS} items per call`),
});

export type SyncStatus = 'created' | 'duplicate' | 'rejected';
export type SyncResult = { sequenceKey: string; status: SyncStatus; artifactId?: string; reason?: string };
export type SyncResponse = { results: SyncResult[] };

/** A short, value-free description of a zod failure (paths only), safe to return and to log. */
export function issuePaths(e: z.ZodError): string {
  return [...new Set(e.issues.map((i) => i.path.join('.') || '(root)'))].slice(0, 8).join(', ');
}

// GTM Engine -> n8n webhooks (section 4.2; reply shapes confirmed by the owner on 9 Dec) ------------------------------

export const vendorInput = z.object({
  name: str(200),
  website: domain,
  /** Comma-separated review page URLs. */
  reviewUrls: z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.string().max(4000).refine((s) => s === '' || s.split(',').every((u) => z.httpUrl().safeParse(u.trim()).success), 'Review URLs must be comma-separated http(s) URLs')),
});
export const vendorsRequest = z.object({ vendors: z.array(vendorInput).min(1).max(MAX_VENDORS, `At most ${MAX_VENDORS} vendors`) });
export const vendorsResponse = z.object({ accepted: z.number().int().min(0), skippedExisting: z.array(z.string()).default([]) });

export const runRequest = z.object({ stage: z.enum(STAGES) });
export const runResponse = z.object({ started: z.literal(true), stage: z.string() });
/** n8n answers bad input with 400 and this body. */
export const errorResponse = z.object({ error: z.string() });

const tableCounts = z.object({ total: z.number().int().min(0), byStatus: z.record(z.string(), z.number().int().min(0)).default({}) });
export const STATUS_TABLES = ['vendors', 'mentions', 'accounts', 'contacts', 'sequences'] as const;
export const statusResponse = z.object({
  tables: z.object({ vendors: tableCounts, mentions: tableCounts, accounts: tableCounts, contacts: tableCounts, sequences: tableCounts }),
  lastRunAt: z.string().nullable().optional(),
});
export type N8nStatus = z.infer<typeof statusResponse>;

export const feedbackRequest = z.object({
  sequenceKey: str(200),
  decision: z.enum(FEEDBACK_DECISIONS),
  reason: z.string().max(1000).optional(),
  at: z.iso.datetime({ offset: true }),
});
export type FeedbackRequest = z.infer<typeof feedbackRequest>;
export const feedbackResponse = z.object({ ok: z.literal(true), matched: z.number().int().min(0) });

// Research worker <-> n8n (docs/phases/PHASE_CLAUDE_RESEARCH.md section 3; built by the owner in n8n workflow 5) ------

export const RESEARCH_QUEUE_MAX = 5;
export const RESEARCH_STATUSES = ['Briefed', 'No Contacts', 'Research Failed'] as const;
export type ResearchStatus = (typeof RESEARCH_STATUSES)[number];
export const PROOF_KINDS = ['cost', 'handover'] as const;

const anyText = z.preprocess((v) => (v == null ? '' : typeof v === 'number' ? String(v) : v), z.string().trim().max(20_000));
export const queueLeader = z.object({
  apolloId: str(120),
  firstName: anyText,
  lastNameHint: anyText,
  title: anyText,
});
export const queueAccount = z.object({
  domain,
  company: str(200),
  industry: anyText,
  employees: z.preprocess((v) => (v == null || v === '' ? null : v), z.union([z.number(), z.string()]).nullable()),
  revenue: anyText,
  country: anyText,
  whatVendorRuns: anyText,
  relationshipConfidence: anyText,
  confidenceReason: anyText,
  abVariant: variant,
  vendorTerms: z.array(z.string().trim()).default([]),
  leaders: z.array(queueLeader).max(50).default([]),
});
const limits = z.object({
  email1MaxWords: z.number().int().positive(),
  email2MaxWords: z.number().int().positive(),
  email3MaxWords: z.number().int().positive(),
  linkedin1MaxChars: z.number().int().positive(),
  linkedin2MaxWords: z.number().int().positive(),
  maxContacts: z.number().int().positive(),
});
export const researchConfig = z.object({
  version: z.union([z.string(), z.number()]),
  briefSystem: str(50_000),
  draftSystem: str(50_000),
  criticSystem: str(50_000),
  proofLines: z.object({ cost: str(500), handover: str(500) }),
  proofByRole: z.record(z.string().trim().toUpperCase(), z.enum(PROOF_KINDS)).refine((r) => Object.keys(r).length > 0, 'proofByRole is empty'),
  variantQuestions: z.object({ A: str(500), B: str(500) }),
  limits,
  bannedPhrases: z.array(z.string()).default([]),
  howFoundPattern: z.string().default(''),
  criticismPattern: z.string().default(''),
  cadence: z.unknown().optional(),
});
export type ResearchConfig = z.infer<typeof researchConfig>;
export type QueueAccount = z.infer<typeof queueAccount>;
/** Accounts are checked one by one by the worker (one bad row must not drop the batch); config must be whole. */
export const researchQueueResponse = z.object({ accounts: z.array(z.unknown()).max(RESEARCH_QUEUE_MAX), config: researchConfig });

const draftEmail = z.object({ subject: z.string(), body: z.string() });
export const researchResultContact = z.object({
  apolloId: str(120),
  roleType: z.string(),
  roleAngle: z.string(),
  hook: z.string(),
  hookSource: z.string(),
  hookIsPersonal: z.boolean(),
  sequence: z.object({
    proofLine: z.string(),
    email1: draftEmail,
    email2: draftEmail,
    email3: draftEmail,
    linkedin1: z.string(),
    linkedin2: z.string(),
    draftBasis: z.string(),
    lintIssues: z.array(z.string()),
  }),
});
export const researchResultRequest = z.object({
  domain,
  status: z.enum(RESEARCH_STATUSES),
  platformName: z.string(),
  platformDescription: z.string(),
  platformUsers: z.string(),
  inHouseEngineering: z.string(),
  companyNews: z.string(),
  brief: z.string(),
  briefSources: z.array(z.string()),
  abVariant: variant,
  model: z.string(),
  contacts: z.array(researchResultContact),
});
export type ResearchResultRequest = z.infer<typeof researchResultRequest>;
export const researchResultResponse = z.object({
  ok: z.boolean(),
  domain: z.string(),
  status: z.string(),
  contacts: z.array(z.object({ apolloId: z.string(), emailFound: z.boolean().optional(), sequenceStatus: z.string().optional() })).default([]),
});
