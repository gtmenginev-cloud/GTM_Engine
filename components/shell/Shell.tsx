'use client';

import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { EmailChat } from '@/components/mail/EmailChat';
import { AskPanel, type AskContent } from './AskPanel';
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
  emailChat,
  children,
}: {
  user: ShellUser;
  home: string;
  offers: { id: string; name: string }[];
  killSwitch: boolean;
  sentToday: number;
  counts: SidebarCounts;
  credits: CreditsSummary | null;
  /** Email chat is on for this account (EMAIL_CHAT_ENABLED, EMAIL_CHAT_USERS) and it can operate. The server actions check again. */
  emailChat: boolean;
  children: ReactNode;
}) {
  // One side panel at a time: Ask or Email chat.
  const [panel, setPanel] = useState<'ask' | 'mail' | null>(null);
  const [ask, setAsk] = useState<AskContent | null>(null);
  const toggleAsk = useCallback(() => setPanel((p) => (p === 'ask' ? null : 'ask')), []);
  const toggleMail = useCallback(() => setPanel((p) => (p === 'mail' ? null : 'mail')), []);

  return (
    <ShellContext.Provider value={{ toggleAsk, setAsk }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh' }}>
        <Sidebar home={home} counts={counts} credits={credits} />
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <TopBar user={user} offers={offers} killSwitch={killSwitch} sentToday={sentToday} onAsk={toggleAsk} onEmail={emailChat ? toggleMail : undefined} />
          {killSwitch && (
            <div role="alert" className="killbar">
              <strong>Kill switch is on.</strong> No email leaves and background jobs are paused. Messages already sent cannot be recalled.
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', flex: 1, minHeight: 0, alignItems: 'flex-start' }}>
            {children}
            {panel === 'ask' && <AskPanel content={ask ?? DEFAULT_ASK} onClose={toggleAsk} />}
            {panel === 'mail' && <EmailChat onClose={toggleMail} />}
          </div>
        </div>
      </div>
    </ShellContext.Provider>
  );
}
