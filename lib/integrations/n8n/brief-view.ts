import { BRIEF_KEYS } from './constants';

/**
 * The research brief synced from n8n (PHASE_CLAUDE_RESEARCH.md section 5), read back from an account's research
 * answers for display. Pure: the pages load the rows with the signed-in user's client (RLS applies).
 */
export type BriefRow = { question_key: string; value: string | null; retrieved_at: string | null; campaign_id: string | null };
export type ResearchBriefView = { brief: string; sources: string[]; model: string | null; at: string | null; campaignId: string | null };

export function briefFromAnswers(rows: readonly BriefRow[]): ResearchBriefView | null {
  const latest = rows
    .filter((r) => r.question_key === BRIEF_KEYS.brief && r.value?.trim())
    .sort((a, b) => (b.retrieved_at ?? '').localeCompare(a.retrieved_at ?? ''))[0];
  if (!latest) return null;
  const same = (k: string) => rows.find((r) => r.question_key === k && r.campaign_id === latest.campaign_id)?.value?.trim() || null;
  const sources = (same(BRIEF_KEYS.sources) ?? '').split('\n').map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s));
  return { brief: latest.value!.trim(), sources, model: same(BRIEF_KEYS.model), at: latest.retrieved_at, campaignId: latest.campaign_id };
}

/** "https://www.acme.example/about/team" → "acme.example/about/team" (for link text). */
export function sourceLabel(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname === '/' ? '' : u.pathname.replace(/\/$/, '');
    const s = `${u.hostname.replace(/^www\./, '')}${path}`;
    return s.length > 70 ? `${s.slice(0, 69)}…` : s;
  } catch {
    return url;
  }
}
