import type { z } from 'zod';
import { N8nError, N8nHttpError, type N8nClient } from '@/lib/integrations/n8n/client';
import {
  domain as domainSchema, queueAccount, researchQueueResponse, RESEARCH_QUEUE_MAX,
  type QueueAccount, type ResearchConfig, type ResearchResultRequest, type ResearchStatus,
} from '@/lib/integrations/n8n/contract';
import { buildBrief, cleanSources, clip, filterContacts, httpUrlOrEmpty, LIMITS, MAX_CONTACTS } from './brief';
import { lintSequence } from './lint';
import { criticPrompt, proofLineFor, researchPrompt, variantQuestion, writerPrompt, type ContactContext, type Prompt } from './prompts';
import { ModelCallError, type CallKind, type ModelReply, type ResearchModel } from './providers';
import { draftOutput, researchOutput, type DraftOutput } from './schemas';
import { makeScrub, scrubDeep } from '@/lib/integrations/n8n/scrub';

/**
 * One batch of the research worker (PHASE_CLAUDE_RESEARCH.md section 4). Everything that talks to the outside comes in
 * through `deps`, so tests run it against a fake n8n and a mocked model.
 *
 * Output rule: `log` receives counts and fixed messages only. Never a company, person, email, draft, prompt or secret.
 * The one exception is the dry run, which prints the bodies it would post: dry runs read the synthetic fixture only.
 */
export type Counts = {
  accounts: number; invalidRows: number; briefed: number; noContacts: number; failed: number;
  contacts: number; sequencesClean: number; sequencesWithIssues: number; modelCalls: number; modelRetries: number;
  posted: number; postErrors: number; syncStarted: boolean;
};
export type WorkerDeps = {
  model: ResearchModel;
  limit: number;
  dryRun: boolean;
  /** Live runs only. */
  n8n?: Pick<N8nClient, 'researchQueue' | 'postResearchResult' | 'runStage'>;
  /** Dry runs only: the parsed tests/fixtures/research-queue.example.json. */
  fixture?: unknown;
  log: (line: string) => void;
  /** Dry runs only: receives each body that a live run would post. */
  printBody?: (body: ResearchResultRequest) => void;
};

const zero = (): Counts => ({ accounts: 0, invalidRows: 0, briefed: 0, noContacts: 0, failed: 0, contacts: 0, sequencesClean: 0, sequencesWithIssues: 0, modelCalls: 0, modelRetries: 0, posted: 0, postErrors: 0, syncStarted: false });

/** A model call, retried once when it throws or its answer fails validation. */
async function callWithRetry<S extends z.ZodType>(m: ResearchModel, kind: CallKind, p: Prompt, schema: S, counts: Counts): Promise<ModelReply<z.infer<S>>> {
  for (let attempt = 1; ; attempt++) {
    counts.modelCalls++;
    try {
      return await m.call({ kind, system: p.system, prompt: p.prompt, schema });
    } catch (e) {
      if (attempt >= 2) throw e instanceof ModelCallError ? e : new ModelCallError(`model call failed (${errorKind(e)})`);
      counts.modelRetries++;
    }
  }
}

function emptyResult(a: Pick<QueueAccount, 'domain' | 'abVariant'>, status: ResearchStatus, model: string): ResearchResultRequest {
  return { domain: a.domain, status, platformName: '', platformDescription: '', platformUsers: '', inHouseEngineering: '', companyNews: '', brief: '', briefSources: [], abVariant: a.abVariant, model, contacts: [] };
}

const clipDraft = (d: DraftOutput) => ({
  email1: { subject: clip(d.email1.subject, LIMITS.subject), body: clip(d.email1.body, LIMITS.body) },
  email2: { subject: clip(d.email2.subject, LIMITS.subject), body: clip(d.email2.body, LIMITS.body) },
  email3: { subject: clip(d.email3.subject, LIMITS.subject), body: clip(d.email3.body, LIMITS.body) },
  linkedin1: clip(d.linkedin1, LIMITS.linkedin),
  linkedin2: clip(d.linkedin2, LIMITS.linkedin),
  draftBasis: clip(d.draftBasis, LIMITS.draftBasis),
});

/** Research one account and draft its contacts. Throws ModelCallError when a model call fails twice. */
export async function researchAccount(a: QueueAccount, config: ResearchConfig, m: ResearchModel, counts: Counts): Promise<ResearchResultRequest> {
  const scrub = makeScrub(a.vendorTerms);
  const roleTypes = Object.keys(config.proofByRole);
  const maxContacts = Math.min(MAX_CONTACTS, config.limits.maxContacts);

  const research = await callWithRetry(m, 'research', researchPrompt(a, config, maxContacts, scrub), researchOutput(roleTypes), counts);
  // Model output feeds the next prompts and the brief: scrubbed again (prompts scrub too; this covers the brief).
  const r = scrubDeep(research.data, scrub);
  const models = new Set([research.model]);
  const contacts = filterContacts(r.contacts, a.leaders, maxContacts);
  const sources = cleanSources([...r.sources, ...research.sources, ...contacts.map((c) => c.hookSource)]);
  const facts = {
    platformName: clip(r.platformName, LIMITS.platformName), platformDescription: clip(r.platformDescription, LIMITS.text), platformUsers: clip(r.platformUsers, LIMITS.platformUsers),
    inHouseEngineering: clip(r.inHouseEngineering, LIMITS.inHouseEngineering), companyNews: clip(r.companyNews, LIMITS.text),
  };
  const brief = buildBrief(a, r, contacts, sources);
  if (!contacts.length) return { ...emptyResult(a, 'No Contacts', research.model), ...facts, brief, briefSources: sources };

  const leader = new Map(a.leaders.map((l) => [l.apolloId, l]));
  const out: ResearchResultRequest['contacts'] = [];
  for (const c of contacts) {
    const proofLine = proofLineFor(config, c.roleType);
    const question = variantQuestion(config, a.abVariant, r.platformName);
    const ctx: ContactContext = { account: a, research: r, contact: c, leaderTitle: leader.get(c.apolloId)?.title ?? '', firstName: leader.get(c.apolloId)?.firstName ?? '', proofLine, variantQuestion: question };
    const lintCtx = { config, proofLine, variantQuestion: question, vendorTerms: a.vendorTerms };
    const written = await callWithRetry(m, 'draft', writerPrompt(ctx, config, scrub), draftOutput, counts);
    const firstIssues = lintSequence(written.data, lintCtx);
    const revised = await callWithRetry(m, 'draft', criticPrompt(ctx, config, written.data, firstIssues, scrub), draftOutput, counts);
    models.add(written.model).add(revised.model);
    const issues = lintSequence(revised.data, lintCtx);
    if (issues.length) counts.sequencesWithIssues++; else counts.sequencesClean++;
    out.push({
      apolloId: c.apolloId, roleType: c.roleType, roleAngle: clip(c.roleAngle, LIMITS.text), hook: clip(c.hook, LIMITS.text),
      hookSource: httpUrlOrEmpty(c.hookSource), hookIsPersonal: c.hookIsPersonal,
      sequence: { proofLine: clip(proofLine, LIMITS.proofLine), ...clipDraft(revised.data), lintIssues: issues },
    });
  }
  counts.contacts += out.length;
  return { ...emptyResult(a, 'Briefed', [...models].join(', ')), ...facts, brief, briefSources: sources, contacts: out };
}

export const errorKind = (e: unknown) => (e instanceof N8nHttpError ? `HTTP ${e.status}` : e instanceof N8nError ? e.constructor.name : e instanceof Error ? e.name : 'error');

export async function runBatch(d: WorkerDeps): Promise<Counts> {
  const counts = zero();
  if (!Number.isInteger(d.limit) || d.limit < 1 || d.limit > RESEARCH_QUEUE_MAX) throw new Error(`--limit must be 1 to ${RESEARCH_QUEUE_MAX}`);
  if (!d.dryRun && !d.n8n) throw new Error('a live run needs the n8n client');

  // A dry run never calls the queue: the queue marks rows Researching in n8n.
  const queue = d.dryRun ? researchQueueResponse.parse(d.fixture) : await d.n8n!.researchQueue(d.limit);
  const rows = queue.accounts.slice(0, d.limit);
  counts.accounts = rows.length;
  d.log(`${d.dryRun ? '[dry run] ' : ''}provider ${d.model.provider}: ${rows.length} account(s) to research`);

  for (const raw of rows) {
    const parsed = queueAccount.safeParse(raw);
    let body: ResearchResultRequest;
    if (!parsed.success) {
      counts.invalidRows++;
      // Post Research Failed when the row still has a domain, so it does not stay "Researching" in n8n.
      const dom = domainSchema.safeParse((raw as { domain?: unknown })?.domain);
      if (!dom.success) continue;
      const v = (raw as { abVariant?: unknown }).abVariant === 'B' ? 'B' : 'A';
      body = emptyResult({ domain: dom.data, abVariant: v }, 'Research Failed', d.model.provider);
    } else {
      try {
        body = await researchAccount(parsed.data, queue.config, d.model, counts);
      } catch (e) {
        // ModelCallError text is written in providers.ts (stop reason, schema paths): never prompt or output text.
        d.log(`account failed: ${e instanceof ModelCallError ? e.message : errorKind(e)}`);
        body = emptyResult(parsed.data, 'Research Failed', d.model.provider);
      }
    }
    if (body.status === 'Briefed') counts.briefed++;
    else if (body.status === 'No Contacts') counts.noContacts++;
    else counts.failed++;

    if (d.dryRun) { d.printBody?.(body); continue; }
    try {
      await d.n8n!.postResearchResult(body);
      counts.posted++;
    } catch (e) {
      counts.postErrors++;
      d.log(`posting a result failed: ${errorKind(e)}`);
    }
  }

  if (!d.dryRun && counts.briefed > 0) {
    try {
      await d.n8n!.runStage('sync');
      counts.syncStarted = true;
    } catch (e) {
      d.log(`starting the n8n sync failed: ${errorKind(e)}`);
    }
  }
  d.log(summary(counts, d.dryRun));
  return counts;
}

export function summary(c: Counts, dryRun: boolean): string {
  return [
    `${dryRun ? '[dry run] ' : ''}accounts ${c.accounts}: briefed ${c.briefed}, no contacts ${c.noContacts}, research failed ${c.failed}${c.invalidRows ? `, invalid rows ${c.invalidRows}` : ''}`,
    `contacts ${c.contacts}: sequences clean ${c.sequencesClean}, with lint issues ${c.sequencesWithIssues}`,
    `model calls ${c.modelCalls} (retries ${c.modelRetries})`,
    dryRun ? 'n8n not called (dry run)' : `posted ${c.posted}, post errors ${c.postErrors}, sync ${c.syncStarted ? 'started' : 'not started'}`,
  ].join('\n');
}
