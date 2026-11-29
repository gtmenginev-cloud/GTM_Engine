import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { AskPanel, type AskContent } from './AskPanel';
import { Sidebar, type NavKey } from './Sidebar';
import { TopBar } from './TopBar';
import { routes } from '../routes';

const AskContext = createContext<{ toggleAsk: () => void }>({ toggleAsk: () => {} });

/** Lets page content (e.g. an "Ask why" link) open the Ask panel. */
export const useAsk = () => useContext(AskContext);

const homesWithCredits: string[] = [routes.homeManager, routes.homeCampaign];

export function AppShell({
  active,
  home,
  person,
  role,
  scope,
  ask,
  layout = 'page',
  children,
}: {
  active: NavKey;
  /** Route of the Home that the sidebar "Home" link goes to. */
  home: string;
  person: string;
  role: string;
  scope?: string;
  ask: AskContent;
  /** `page` wraps children in a padded, max-width <main>; `bare` leaves layout to the page. */
  layout?: 'page' | 'bare';
  children: ReactNode;
}) {
  const [askOpen, setAskOpen] = useState(false);
  const toggleAsk = useCallback(() => setAskOpen((o) => !o), []);

  return (
    <AskContext.Provider value={{ toggleAsk }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', minHeight: '100vh' }}>
        <Sidebar active={active} home={home} showCredits={homesWithCredits.includes(home)} />
        <div style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <TopBar person={person} role={role} scope={scope} onAsk={toggleAsk} />
          <div style={{ display: 'flex', flexWrap: 'wrap', flex: 1, minHeight: 0, alignItems: 'flex-start' }}>
            {layout === 'page' ? (
              <main
                style={{
                  flex: '1 1 480px',
                  minWidth: 0,
                  maxWidth: 1240,
                  padding: 24,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 20,
                }}
              >
                {children}
              </main>
            ) : (
              children
            )}
            {askOpen && <AskPanel content={ask} onClose={toggleAsk} />}
          </div>
        </div>
      </div>
    </AskContext.Provider>
  );
}
