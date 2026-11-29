import { PageHeader } from '@/components/PageHeader';
import { StaticNotice } from '@/components/StaticNotice';

export const metadata = { title: 'Referrals · GTM Engine' };

const TILES = [
  { name: "Employees", value: "11 consented", note: "warm paths from colleagues" },
  { name: "Current clients", value: "6 champions", note: "ask for intros" },
  { name: "Past-client champions", value: "9 tracked", note: "job changes detected by re-enrichment every 30 days" },
  { name: "Channel partners", value: "2 partners", note: "account overlap only; deal registration locks" },
  { name: "Investors and advisors", value: "3", note: "intro asks" },
  { name: "Pipeline", value: "$40k referral-sourced", note: "this quarter (example)" },
];

export default function Page() {
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Referrals" subtitle="Five referrer types. Asks, intros and meetings are logged automatically; LinkedIn intros need a one-tap &quot;Done&quot;." />
      <StaticNotice what="Referrals" />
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
