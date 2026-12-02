import { weekStart } from '@/lib/providers/apollo/week';
import type { Decision } from './state';

/** One draft as Analytics counts it. Pure: totals are always the sum of their parts. */
export type DraftRecord = { id: string; sequence_id: string | null; outcome: 'approved' | 'edited' | 'rejected' | 'pending'; at: string };
export type DraftCounts = { made: number; approved: number; edited: number; rejected: number; pending: number };
export type WeekRow = { week: string; approved: number; edited: number; rejected: number; pending: number; sent: number; replies: number; meetings: number };

/** Mondays from `days` ago to now. */
export function weeksBack(days: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let t = new Date(weekStart(new Date(now.getTime() - days * 864e5).toISOString())); t <= now; t = new Date(t.getTime() + 7 * 864e5)) out.push(t.toISOString().slice(0, 10));
  return out;
}

/** Decisions made in this browser replace the pending state of the same draft. */
export function withDecisions(records: DraftRecord[], decisions: Record<string, Decision>): DraftRecord[] {
  return records.map((r) => {
    const d = decisions[r.id];
    return d && r.outcome === 'pending' ? { ...r, outcome: d.status === 'rejected' ? 'rejected' : d.edited ? 'edited' : 'approved', at: d.at } : r;
  });
}

export function countDrafts(records: DraftRecord[]): DraftCounts {
  const c: DraftCounts = { made: records.length, approved: 0, edited: 0, rejected: 0, pending: 0 };
  for (const r of records) c[r.outcome]++;
  return c;
}
