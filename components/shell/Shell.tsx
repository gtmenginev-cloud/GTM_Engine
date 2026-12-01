'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AskPanel, type AskContent, type AskTurn } from './AskPanel';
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

  return (
    <ShellContext.Provider value={{ toggleAsk, setAsk }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh' }}>
        <Sidebar home={home} counts={counts} credits={credits} />
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <TopBar user={user} offers={offers} killSwitch={killSwitch} sentToday={sentToday} onAsk={toggleAsk} />
          {killSwitch && (
            <div role="alert" className="killbar">
              <strong>Kill switch is on.</strong> No email leaves and background jobs are paused. Messages already sent cannot be recalled.
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', flex: 1, minHeight: 0, alignItems: 'flex-start' }}>
            {children}
            {askOpen && <AskPanel content={ask ?? DEFAULT_ASK} onClose={toggleAsk} mail={askMail} turns={turns} setTurns={setTurns} />}
          </div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
