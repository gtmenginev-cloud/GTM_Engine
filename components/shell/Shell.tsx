'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { checkAskUpdates, type AskUpdates } from '@/lib/actions/ask';
import { badgeCounts, badgeLabel, badgeTotal, claimUnsummarised, cursorKey, readCursor, saveCursor, shownKey, summarisedKey, type BadgeCount } from '@/lib/ask/seen';
import { AskPanel, type AskContent, type AskTurn, type SummaryRequest } from './AskPanel';
import { Sidebar, type CreditsSummary, type SidebarCounts } from './Sidebar';
import { TopBar, type ShellUser } from './TopBar';

type ShellCtx = { toggleAsk: () => void; setAsk: (c: AskContent | null) => void };
const ShellContext = createContext<ShellCtx>({ toggleAsk: () => {}, setAsk: () => {} });
export const useShell = () => useContext(ShellContext);

const DEFAULT_ASK: AskContent = {
  context: 'This screen',
  question: '',
  answer: 'Ask about any account, campaign or number. Ask reads the CRM, the Brain and campaign results, links the records it used, and never sends anything itself.',
  sources: [],
  actions: [],
};

const REFRESH_MS = 30_000;
const CURSOR_PREFIX = cursorKey('');
/** Ids per source in one automatic summary (the server also caps the whole call at 20). */
const SUMMARY_IDS = 20;
export type AskUpdateSource = AskUpdates['sources'][number];

function summaryLabel(counts: { name: string; n: number; words: [string, string] }[]) {
  const parts = counts.filter((c) => c.n).map((c) => `${c.n} ${c.n === 1 ? c.words[0] : c.words[1]}`);
  return `Summary of ${parts.join(' and ')}`;
}

/** App shell: sidebar, top bar, Ask panel. Rendered once by app/(app)/layout.tsx with server data. */
export function Shell({
  user,
  home,
  offers,
  killSwitch,
  sentToday,
  counts,
  credits,
  askMail,
  children,
}: {
  user: ShellUser;
  home: string;
  offers: { id: string; name: string }[];
  killSwitch: boolean;
  sentToday: number;
  counts: SidebarCounts;
  credits: CreditsSummary | null;
  /** Email in Ask is on for this account (operate role + EMAIL_CHAT_ENABLED / EMAIL_CHAT_USERS). The server checks again. */
  askMail: boolean;
  children: ReactNode;
}) {
  const [askOpen, setAskOpen] = useState(false);
  const [ask, setAsk] = useState<AskContent | null>(null);
  /** The Ask conversation lives here so it survives closing and reopening the panel (DECISIONS D45). */
  const [turns, setTurns] = useState<AskTurn[]>([]);
  const toggleAsk = useCallback(() => setAskOpen((o) => !o), []);
  /** Docked on the right, or expanded to a large chat window (D74). Kept across closing and reopening. */
  const [askExpanded, setAskExpanded] = useState(false);
  const toggleExpand = useCallback(() => setAskExpanded((x) => !x), []);

  // Always-on update check (DECISIONS D47): every 30 s while the tab is visible, panel open or not. Read only, never
  // a model call. Each source is read from its own cursor in localStorage. Both flags belong to this effect run (Strict
  // Mode mounts twice in development; a shared flag dropped the first load before, see 157b205).
  const [updates, setUpdates] = useState<AskUpdateSource[] | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const known = useRef<string[]>([]);
  useEffect(() => {
    let stopped = false;
    let loading = false;
    const refresh = async () => {
      if (loading || document.visibilityState !== 'visible') return;
      loading = true;
      try {
        // Every stored cursor, including on the first poll (before the source list is known).
        const cursors: Record<string, string> = {};
        const names = new Set(known.current);
        for (const k of Object.keys(window.localStorage)) if (k.startsWith(CURSOR_PREFIX)) names.add(k.slice(CURSOR_PREFIX.length));
        for (const name of names) {
          const c = /^[a-z_]{1,30}$/.test(name) ? readCursor(window.localStorage, name) : undefined;
          if (c) cursors[name] = c;
        }
        const r = await checkAskUpdates({ cursors });
        if (stopped) return;
        if (!r.ok) return setPollError(r.error);
        known.current = r.result.sources.map((s) => s.name);
        setUpdates(r.result.sources);
        setPollError(null);
        setCheckedAt(new Date().toLocaleTimeString());
      } catch {
        if (!stopped) setPollError('Could not check for updates. Retrying.');
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  // Badge: items not shown in the panel yet. `shownTick` re-reads localStorage after the panel marks items shown.
  const [shownTick, setShownTick] = useState(0);
  const badge: BadgeCount[] = useMemo(
    () => (updates ? badgeCounts(window.localStorage, updates.map((u) => ({ name: u.name, ids: u.items.map((i) => i.id), badge: u.badge }))) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [updates, shownTick],
  );

  // Panel open: mark everything shown and ask for ONE summary of the items no tab has summarised yet. The model is
  // called only here, never by the poll. Runs again when new items arrive while the panel is open.
  const [summary, setSummary] = useState<SummaryRequest | null>(null);
  useEffect(() => {
    if (!askOpen || !updates) return;
    const store = window.localStorage;
    const want: SummaryRequest['summarise'] = [];
    const label: { name: string; n: number; words: [string, string] }[] = [];
    for (const u of updates) {
      const ids = u.items.map((i) => i.id);
      if (!ids.length) continue;
      const fresh = claimUnsummarised(store, ids, summarisedKey(u.name)).slice(0, SUMMARY_IDS);
      claimUnsummarised(store, ids, shownKey(u.name));
      if (fresh.length) {
        want.push({ source: u.name, ids: fresh, cursor: readCursor(store, u.name) });
        label.push({ name: u.name, n: fresh.length, words: u.badge ?? ['new item', 'new items'] });
      }
    }
    setShownTick((t) => t + 1);
    if (want.length) setSummary({ summarise: want, shown: summaryLabel(label) });
  }, [askOpen, updates]);

  // Panel closed: move each cursor to the newest item it showed, so the next poll reads only newer platform items.
  const latest = useRef(updates);
  latest.current = updates;
  useEffect(() => {
    if (askOpen) return;
    for (const u of latest.current ?? []) saveCursor(window.localStorage, u.name, u.cursor);
  }, [askOpen]);

  const total = badgeTotal(badge);
  return (
    <ShellContext.Provider value={{ toggleAsk, setAsk }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh' }}>
        <Sidebar home={home} counts={counts} credits={credits} />
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <TopBar user={user} offers={offers} killSwitch={killSwitch} sentToday={sentToday} onAsk={toggleAsk} askBadge={{ total: askOpen ? 0 : total, label: askOpen ? 'Ask' : badgeLabel(badge) }} />
          {killSwitch && (
            <div role="alert" className="killbar">
              <strong>Kill switch is on.</strong> No email leaves and background jobs are paused. Messages already sent cannot be recalled.
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', flex: 1, minHeight: 0, alignItems: 'flex-start' }}>
            {children}
            {askOpen && (
              <AskPanel
                content={ask ?? DEFAULT_ASK}
                onClose={toggleAsk}
                mail={askMail}
                turns={turns}
                setTurns={setTurns}
                updates={updates}
                updateError={pollError}
                checkedAt={checkedAt}
                summary={summary}
                onSummaryTaken={() => setSummary(null)}
                expanded={askExpanded}
                onToggleExpand={toggleExpand}
              />
            )}
          </div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
