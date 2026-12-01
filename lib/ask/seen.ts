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

/** How many of `ids` are not in the stored list (for the unread badge). Unknown storage counts nothing as new. */
export function unreadCount(store: Store, ids: string[], key: string): number {
  try {
    const seen = read(store, key);
    return new Set(ids.filter((id) => !seen.includes(id))).size;
  } catch {
    return 0;
  }
}
