import type { QueueAccount } from '@/lib/integrations/n8n/contract';
import type { Contact } from './prompts';
import type { ResearchOutput } from './schemas';

/**
 * Contact filtering and the brief (PHASE_CLAUDE_RESEARCH.md section 4). Lengths are clipped to what the sync contract
 * accepts (lib/integrations/n8n/contract.ts syncItem), so n8n can pass the values straight through to GTM Engine.
 */
export const MAX_CONTACTS = 3;
export const LIMITS = { brief: 8000, sources: 30, platformName: 300, platformUsers: 300, inHouseEngineering: 500, text: 1000, proofLine: 500, subject: 200, body: 5000, linkedin: 3000, draftBasis: 4000, lintIssues: 4000 } as const;

export const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`);

/** Contacts whose apolloId is in the leaders list, first occurrence only, at most min(3, maxContacts). */
export function filterContacts(contacts: readonly Contact[], leaders: QueueAccount['leaders'], maxContacts: number): Contact[] {
  const allowed = new Set(leaders.map((l) => l.apolloId));
  const seen = new Set<string>();
  const out: Contact[] = [];
  for (const c of contacts) {
    if (!allowed.has(c.apolloId) || seen.has(c.apolloId)) continue;
    seen.add(c.apolloId);
    out.push(c);
  }
  return out.slice(0, Math.max(0, Math.min(MAX_CONTACTS, maxContacts)));
}

/** http(s) URLs only, deduplicated, at most 30 (the sync contract's limit). */
export function cleanSources(urls: readonly string[]): string[] {
  const out: string[] = [];
  for (const u of urls) {
    try {
      const url = new URL(u.trim());
      if ((url.protocol === 'http:' || url.protocol === 'https:') && u.length <= 2000 && !out.includes(url.href)) out.push(url.href);
    } catch { /* not a URL: dropped */ }
  }
  return out.slice(0, LIMITS.sources);
}

export const httpUrlOrEmpty = (u: string) => cleanSources([u])[0] ?? '';

/** The brief as markdown: platform, users, engineering, news, contacts with angle and hook, sources. */
export function buildBrief(a: QueueAccount, r: Omit<ResearchOutput, 'contacts' | 'sources'>, contacts: readonly Contact[], sources: readonly string[]): string {
  const leader = new Map(a.leaders.map((l) => [l.apolloId, l]));
  const para = (label: string, v: string) => (v.trim() ? `**${label}:** ${v.trim()}` : `**${label}:** not found`);
  const contactLines = contacts.map((c) => {
    const l = leader.get(c.apolloId);
    const who = [l?.firstName, l?.lastNameHint].filter(Boolean).join(' ') || c.apolloId;
    const src = httpUrlOrEmpty(c.hookSource);
    return `- **${who}**, ${l?.title || c.roleType} (${c.roleType}). Angle: ${c.roleAngle} Hook: ${c.hook}${src ? ` ([source](${src}))` : ''}`;
  });
  const parts = [
    `## ${a.company}: research brief`,
    para('Platform', [r.platformName, r.platformDescription].filter((x) => x.trim()).join('. ')),
    para('Users', r.platformUsers),
    para('In-house engineering', r.inHouseEngineering),
    para('Recent news', r.companyNews),
    `### Contacts\n${contactLines.join('\n') || '- none matched the leaders list'}`,
  ];
  const head = parts.join('\n\n');
  // Sources are listed until the brief would pass the limit; the full list still goes as briefSources.
  let brief = `${head}\n\n### Sources`;
  for (const s of sources) {
    if (brief.length + s.length + 3 > LIMITS.brief) break;
    brief += `\n- ${s}`;
  }
  if (!sources.length) brief += '\n- none';
  return clip(brief, LIMITS.brief);
}
