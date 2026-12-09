import { mentionsVendor } from '@/lib/guards/deterministic';
import type { ResearchConfig } from '@/lib/integrations/n8n/contract';
import type { DraftOutput } from './schemas';

/**
 * Rule check for one sequence (PHASE_CLAUDE_RESEARCH.md section 4, "Lint"). Returns issues as short sentences. They go
 * to the critic and to n8n as `lintIssues`, so they never quote the vendor or any prospect detail: only the part,
 * the rule, and config text (limits, banned phrases).
 */
export type LintContext = {
  config: Pick<ResearchConfig, 'limits' | 'bannedPhrases' | 'howFoundPattern' | 'criticismPattern'>;
  proofLine: string;
  variantQuestion: string;
  vendorTerms: readonly string[];
};

export const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const norm = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

const HTML = /<\/?[a-z][^>]*>/i;
const MARKDOWN = /\*\*|__|`|^\s{0,3}#{1,6}\s|\[[^\]\n]+\]\([^)\n]+\)/m;
/** URLs, www., e-mail addresses and bare domains ("acme.com"); "e.g." and "U.S." are not domains. */
const WEB_ADDRESS = /https?:\/\/|\bwww\.|[a-z0-9._%+-]+@[a-z0-9-]+\.|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b(?!\.?[a-z])/i;

/** A config pattern as a case-insensitive regex; one that does not compile is matched as plain text (fail closed). */
export function configPattern(p: string): RegExp | null {
  if (!p.trim()) return null;
  try {
    return new RegExp(p, 'i');
  } catch {
    return new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }
}

type Part = { name: string; text: string };
const parts = (s: DraftOutput): Part[] => [
  { name: 'email 1 subject', text: s.email1.subject }, { name: 'email 1', text: s.email1.body },
  { name: 'email 2 subject', text: s.email2.subject }, { name: 'email 2', text: s.email2.body },
  { name: 'email 3 subject', text: s.email3.subject }, { name: 'email 3', text: s.email3.body },
  { name: 'LinkedIn 1', text: s.linkedin1 }, { name: 'LinkedIn 2', text: s.linkedin2 },
];

export function lintSequence(s: DraftOutput, c: LintContext): string[] {
  const issues: string[] = [];
  const L = c.config.limits;
  const overWords = (name: string, t: string, max: number) => { const n = words(t); if (n > max) issues.push(`${name} is ${n} words (max ${max})`); };
  overWords('email 1', s.email1.body, L.email1MaxWords);
  overWords('email 2', s.email2.body, L.email2MaxWords);
  overWords('email 3', s.email3.body, L.email3MaxWords);
  if (s.linkedin1.length > L.linkedin1MaxChars) issues.push(`LinkedIn 1 is ${s.linkedin1.length} characters (max ${L.linkedin1MaxChars})`);
  overWords('LinkedIn 2', s.linkedin2, L.linkedin2MaxWords);

  if (WEB_ADDRESS.test(`${s.email1.subject}\n${s.email1.body}`)) issues.push('email 1 has a link or web address (none allowed in email 1)');
  const body1 = norm(s.email1.body);
  if (!body1.includes(norm(c.proofLine))) issues.push('email 1 does not contain the proof line exactly');
  if (!body1.includes(norm(c.variantQuestion))) issues.push('email 1 does not contain the variant question exactly');

  const howFound = configPattern(c.config.howFoundPattern);
  const criticism = configPattern(c.config.criticismPattern);
  for (const p of parts(s)) {
    if (HTML.test(p.text) || MARKDOWN.test(p.text)) issues.push(`${p.name} is not plain text (HTML or markdown)`);
    if (mentionsVendor(p.text, c.vendorTerms)) issues.push(`${p.name} names the outside partner`);
    for (const b of c.config.bannedPhrases) if (b.trim() && norm(p.text).includes(norm(b))) issues.push(`${p.name} uses the banned phrase "${b.trim()}"`);
    if (howFound?.test(p.text)) issues.push(`${p.name} says how we found them`);
    if (criticism?.test(p.text)) issues.push(`${p.name} criticises the current setup`);
  }
  return issues;
}
