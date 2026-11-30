import { STATIC_SCREENS } from './screens';
import { StaticScreenView } from './StaticScreenView';

/**
 * Static roadmap screen rendered exactly as designed (generated from design/screens by scripts/design/export-static.ts).
 * The markup is our own generated content, not user input. Demo names only; the mockups carry their own "Sample data" tag.
 * Only the named screen's states are sent to the browser.
 */
export function StaticScreen({ name }: { name: keyof typeof STATIC_SCREENS }) {
  const s = STATIC_SCREENS[name];
  return <StaticScreenView css={s.css} states={[...s.states]} next={s.next.map((r) => [...r])} />;
}
