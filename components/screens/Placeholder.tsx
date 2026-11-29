import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { routes } from '@/lib/routes';

/** Stand-in for screens that are not built yet. Shown honestly as not built (CLAUDE.md "No fake progress"). */
export function Placeholder({ title }: { title: string }) {
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <PageHeader title={title} subtitle="Not built yet." />
      <div className="card">
        <p style={{ margin: 0, fontSize: 14 }}>
          This screen is planned in docs/BUILD_PLAN.md. <Link href={routes.home}>Back to Home</Link>
        </p>
      </div>
    </main>
  );
}
