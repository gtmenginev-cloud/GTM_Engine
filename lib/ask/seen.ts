/**
 * Once-only automatic summaries (DECISIONS D43, D45). The ids already sent for a summary are kept in the browser's
 * localStorage, shared by every tab and kept across reopening the panel, so the same email is summarised once.
 * Storage is passed in so this is unit tested without a browser.
 */
export const SEEN_KEY = 'gtm.emailChat.summarised'; // name kept from the Email chat so existing browsers do not repeat summaries
export const SEEN_MAX = 200;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

function read(store: Store, key: string): string[] {
  const v: unknown = JSON.parse(store.getItem(key) ?? '[]');
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) throw new Error('corrupt');
  return v;
}

/** Returns the ids not summarised yet and marks them. On blocked or corrupt storage returns [] (no repeated model calls). */
export function claimUnsummarised(store: Store, ids: string[], key = SEEN_KEY): string[] {
  try {
    const seen = read(store, key);
    const fresh = [...new Set(ids)].filter((id) => !seen.includes(id));
    if (fresh.length) store.setItem(key, JSON.stringify([...seen, ...fresh].slice(-SEEN_MAX)));
    return fresh;
  } catch {
    return [];
  }
}

/**
 * Per-source keys (DECISIONS D47). `shown`: ids already shown in the open panel (the badge counts the rest).
 * `summarised`: ids already sent for an automatic summary (Gmail keeps its original key). `cursor`: the newest
 * update time shown, sent back to the server so the poll reads only newer platform items.
 */
export const shownKey = (source: string) => `gtm.ask.shown.${source}`;
export const summarisedKey = (source: string) => (source === 'gmail' ? SEEN_KEY : `gtm.ask.summarised.${source}`);
export const cursorKey = (source: string) => `gtm.ask.cursor.${source}`;

export function readCursor(store: Store, source: string): string | undefined {
  try {
    const v = store.getItem(cursorKey(source));
    return v && Number.isFinite(Date.parse(v)) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Moves the cursor forward only; a stale or invalid value never moves it back. */
export function saveCursor(store: Store, source: string, cursor: string | undefined): void {
  if (!cursor || !Number.isFinite(Date.parse(cursor))) return;
  try {
    const cur = readCursor(store, source);
    if (!cur || Date.parse(cursor) > Date.parse(cur)) store.setItem(cursorKey(source), cursor);
  } catch {
    // storage blocked: the server falls back to the last 24 hours
  }
}

export type SourceUpdates = { name: string; ids: string[]; badge?: [string, string] };
export type BadgeCount = { name: string; count: number; words: [string, string] };

/** Unread items per source: ids not shown yet. */
export function badgeCounts(store: Store, sources: SourceUpdates[]): BadgeCount[] {
  return sources.map((s) => ({ name: s.name, count: unreadCount(store, s.ids, shownKey(s.name)), words: s.badge ?? ['new item', 'new items'] }));
}

/** "Ask", or "Ask, 2 new emails, 3 platform updates" for the button's aria-label. */
export function badgeLabel(counts: BadgeCount[]): string {
  const parts = counts.filter((c) => c.count > 0).map((c) => `${c.count} ${c.count === 1 ? c.words[0] : c.words[1]}`);
  return parts.length ? `Ask, ${parts.join(', ')}` : 'Ask';
}

export const badgeTotal = (counts: BadgeCount[]) => counts.reduce((n, c) => n + c.count, 0);

/** How many of `ids` are not in the stored list (for the unread badge). Unknown storage counts nothing as new. */
export function unreadCount(store: Store, ids: string[], key: string): number {
  try {
    const seen = read(store, key);
    return new Set(ids.filter((id) => !seen.includes(id))).size;
  } catch {
    return 0;
  }
}
