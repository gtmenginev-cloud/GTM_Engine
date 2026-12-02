import type { CompanyResearch } from '@/lib/providers/research/types';
import type { ListRow, PersonRow, CompanyRow, Snap } from './types';
import type { UiStep } from './steps';

/**
 * MOCK: everything a person changes on the Outbound screens is kept here, in the browser only. One pure reducer, so connecting
 * a backend means replacing store.ts and nothing in the screens. Nothing in it can send anything.
 */
export type Decision = { status: 'approved_not_sent' | 'rejected'; edited: boolean; subject: string; body: string; reason: string | null; at: string };
export type Revealed = { last_name: string; email?: string | null; phone?: string | null; phone_pending?: boolean };
export type SavedSearch = { id: string; screen: 'people' | 'companies'; name: string; query: string };

export type WsState = {
  v: 1;
  decisions: Record<string, Decision>;
  newLists: ListRow[];
  listAdds: Record<string, Snap[]>;
  enrolled: Record<string, Snap[]>;
  steps: Record<string, UiStep[]>;
  tasks: Partial<Record<string, { status: 'completed' | 'skipped'; at: string }>>;
  handled: Record<string, string>;
  revealed: Record<string, Revealed>;
  credits: number;
  research: Record<string, CompanyResearch>;
  saved: SavedSearch[];
  columns: Record<string, string[]>;
};

export const INITIAL: WsState = { v: 1, decisions: {}, newLists: [], listAdds: {}, enrolled: {}, steps: {}, tasks: {}, handled: {}, revealed: {}, credits: 0, research: {}, saved: [], columns: {} };

export type WsAction =
  | { type: 'decide'; id: string; decision: Decision }
  | { type: 'undecide'; id: string }
  | { type: 'createList'; list: ListRow }
  | { type: 'addToList'; listId: string; rows: Snap[] }
  | { type: 'enroll'; sequenceId: string; rows: Snap[] }
  | { type: 'saveSteps'; sequenceId: string; steps: UiStep[] }
  | { type: 'task'; id: string; status: 'completed' | 'skipped' | 'scheduled'; at: string }
  | { type: 'handled'; id: string; at: string | null }
  | { type: 'reveal'; personId: string; data: Revealed; credits: number }
  | { type: 'research'; result: CompanyResearch }
  | { type: 'saveSearch'; search: SavedSearch }
  | { type: 'deleteSearch'; id: string }
  | { type: 'columns'; table: string; keys: string[] }
  | { type: 'reset' };

const merge = (old: Snap[] = [], add: Snap[]) => [...old, ...add.filter((a, i) => !old.some((o) => o.id === a.id) && add.findIndex((x) => x.id === a.id) === i)];
const without = <T,>(m: Record<string, T>, id: string) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id));

export function reduce(s: WsState, a: WsAction): WsState {
  switch (a.type) {
    case 'decide': return { ...s, decisions: { ...s.decisions, [a.id]: a.decision } };
    case 'undecide': return { ...s, decisions: without(s.decisions, a.id) };
    case 'createList': return s.newLists.some((l) => l.id === a.list.id) ? s : { ...s, newLists: [...s.newLists, a.list] };
    case 'addToList': return { ...s, listAdds: { ...s.listAdds, [a.listId]: merge(s.listAdds[a.listId], a.rows) } };
    case 'enroll': return { ...s, enrolled: { ...s.enrolled, [a.sequenceId]: merge(s.enrolled[a.sequenceId], a.rows) } };
    case 'saveSteps': return { ...s, steps: { ...s.steps, [a.sequenceId]: a.steps } };
    case 'task': return { ...s, tasks: a.status === 'scheduled' ? without(s.tasks, a.id) : { ...s.tasks, [a.id]: { status: a.status, at: a.at } } };
    case 'handled': return { ...s, handled: a.at ? { ...s.handled, [a.id]: a.at } : without(s.handled, a.id) };
    case 'reveal': return { ...s, credits: s.credits + a.credits, revealed: { ...s.revealed, [a.personId]: { ...s.revealed[a.personId], ...a.data } } };
    case 'research': return { ...s, research: { ...s.research, [a.result.organization_id]: a.result } };
    case 'saveSearch': return { ...s, saved: [...s.saved.filter((x) => !(x.screen === a.search.screen && x.name === a.search.name)), a.search] };
    case 'deleteSearch': return { ...s, saved: s.saved.filter((x) => x.id !== a.id) };
    case 'columns': return { ...s, columns: { ...s.columns, [a.table]: a.keys } };
    case 'reset': return INITIAL;
  }
}

/** Reads stored state. Anything unreadable or from another version starts fresh. */
export function parseState(raw: string | null): WsState {
  if (!raw) return INITIAL;
  try {
    const v = JSON.parse(raw) as WsState;
    return v && v.v === 1 ? { ...INITIAL, ...v } : INITIAL;
  } catch {
    return INITIAL;
  }
}

/** Blocked rows never reach a sequence, research or Reveal. Returns the rest and a sentence that says what was left out. */
export function splitBlocked<T extends Pick<PersonRow | CompanyRow, 'block'>>(rows: T[], label: Record<string, string>): { allowed: T[]; note: string } {
  const blocked = rows.filter((r) => r.block);
  const kinds = [...new Set(blocked.map((r) => label[r.block!.kind]))];
  return { allowed: rows.filter((r) => !r.block), note: blocked.length ? `, ${blocked.length} blocked (${kinds.join(', ')})` : '' };
}
