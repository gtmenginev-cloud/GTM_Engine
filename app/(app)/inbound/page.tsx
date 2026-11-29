import { PageHeader } from '@/components/PageHeader';
import { StaticNotice } from '@/components/StaticNotice';

export const metadata = { title: 'Inbound · GTM Engine' };

const TILES = [
  { name: "Leads inbox", value: "14 this month", note: "5 SQL-ready, 3 waiting; routing: existing owner, then lock, then offering owner" },
  { name: "AI visibility", value: "21%", note: "50 buyer prompts tracked (Semrush AI Visibility toolkit)" },
  { name: "Pages and SEO", value: "4 to fix", note: "3 pages still on the previous story" },
  { name: "Concierge", value: "23 chats", note: "4 booked calls" },
  { name: "Visitors", value: "31 target companies", note: "company level only; 6 became outbound signals" },
  { name: "Content hub", value: "86 downloads", note: "ROI calculator leads" },
  { name: "Events", value: "1 upcoming", note: "visit list: 50 contacts" },
  { name: "Directories and reviews", value: "5.0 rating", note: "2 inquiries this month" },
];

export default function Page() {
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Inbound" subtitle="Leads inbox, AI visibility, pages and SEO, concierge, visitors, events and directories. Data will come from Semrush, GA4 and the website." />
      <StaticNotice what="Inbound" />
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
