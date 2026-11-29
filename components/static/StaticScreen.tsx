import { STATIC_SCREENS } from './screens';

/**
 * Static roadmap screen rendered exactly as designed (generated from design/screens by scripts/design/export-static.ts).
 * The markup is our own generated content, not user input. Demo names only; the mockups carry their own "Sample data" tag.
 */
export function StaticScreen({ name }: { name: keyof typeof STATIC_SCREENS }) {
  const s = STATIC_SCREENS[name];
  return (
    <div className="dc" style={{ flex: '1 1 480px', minWidth: 0, display: 'flex' }}>
      <style>{s.css}</style>
      <div style={{ flex: 1, minWidth: 0 }} dangerouslySetInnerHTML={{ __html: s.html }} />
    </div>
  );
}
