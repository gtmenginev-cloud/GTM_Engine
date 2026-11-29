import { PageHeader } from '@/components/PageHeader';
import { StaticNotice } from '@/components/StaticNotice';

export const metadata = { title: 'Content Studio · GTM Engine' };

const TILES = [
  { name: "Strategy and calendar", value: "5 this week", note: "posts, blueprint PDF, carousel" },
  { name: "Blog rewriting", value: "paste a URL", note: "fetch, rewrite to current positioning with fresh proof, diff view" },
  { name: "Social posts", value: "one source, many voices", note: "author approves; LinkedIn posting is manual" },
  { name: "Case studies", value: "interview kit", note: "draft, client naming approval, new proof item" },
  { name: "Website copy", value: "WordPress drafts", note: "via REST API; the web developer publishes (D19)" },
  { name: "Decks and one-pagers", value: "copy first", note: "then a design request" },
  { name: "SEO and GEO briefs", value: "from Semrush gaps", note: "after the hackathon (D14)" },
];

export default function Page() {
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Content Studio" subtitle="Every draft is written from verified proof, in the author's voice, and approved by the author. LinkedIn posting stays manual." />
      <StaticNotice what="Content Studio" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
        {TILES.map((t) => (
          <div key={t.name} className="card">
            <div className="muted-sm" style={{ fontWeight: 600 }}>{t.name}</div>
            <div style={{ font: '700 20px var(--font-display)', color: 'var(--color-heading)', margin: '4px 0' }}>{t.value}</div>
            <div className="muted-sm">{t.note}</div>
          </div>
        ))}
      </div>
    </main>
  );
}
