import Link from 'next/link';
import { BriefMarkdown } from '@/components/BriefMarkdown';
import { S } from '@/components/design';
import { sourceLabel, type ResearchBriefView } from '@/lib/integrations/n8n/brief-view';
import { accountPath } from '@/lib/routes';

/**
 * The research brief synced from n8n, with its sources and the model that researched it (PHASE_CLAUDE_RESEARCH.md
 * section 5). Used on the account page (Research tab) and, collapsed per account, on the Vendor displacement tab.
 */
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'date unknown');

export function ResearchedBy({ view }: { view: ResearchBriefView }) {
  return <span style={{ ...S.muted, fontSize: 12 }}>Researched by {view.model ?? 'model not reported'} · {when(view.at)} · {view.sources.length} source{view.sources.length === 1 ? '' : 's'}</span>;
}

function Body({ view }: { view: ResearchBriefView }) {
  return (
    <>
      <BriefMarkdown text={view.brief} headingLevel={4} />
      <h4 style={{ font: '600 13px Inter,sans-serif', color: 'var(--color-heading)', margin: '12px 0 4px' }}>Sources</h4>
      {view.sources.length ? (
        <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: '20px' }}>
          {view.sources.map((s) => <li key={s}><a href={s} target="_blank" rel="noopener noreferrer">{sourceLabel(s)}</a></li>)}
        </ol>
      ) : <p style={{ ...S.muted, margin: 0, fontSize: 13 }}>No sources reported.</p>}
    </>
  );
}

export function ResearchBriefCard({ view }: { view: ResearchBriefView }) {
  return (
    <section className="card" aria-labelledby="research-brief" style={{ ...S.card, padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <h3 id="research-brief" style={{ ...S.h2, fontSize: 16, margin: 0 }}>Research brief</h3>
        <ResearchedBy view={view} />
      </div>
      <div style={{ marginTop: 8 }}><Body view={view} /></div>
    </section>
  );
}

export type AccountBrief = { accountId: string; accountName: string; view: ResearchBriefView };

/** One collapsible row per account, newest first. */
export function ResearchBriefList({ items }: { items: readonly AccountBrief[] }) {
  return (
    <section className="card" aria-labelledby="n8n-briefs" style={{ ...S.card, padding: 16 }}>
      <h2 id="n8n-briefs" style={{ ...S.h2, margin: '0 0 4px' }}>Research briefs · {items.length}</h2>
      <p style={{ ...S.muted, margin: '0 0 10px', fontSize: 13 }}>Synced from n8n with the drafts. Real prospect data: shown here, never sent to free-tier Gemini.</p>
      {items.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {items.map((it) => (
            <details key={it.accountId} style={{ borderTop: '1px solid var(--color-border)', paddingTop: 6 }}>
              <summary style={{ cursor: 'pointer', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', minHeight: 32 }}>
                <strong style={{ color: 'var(--color-heading)' }}>{it.accountName}</strong>
                <ResearchedBy view={it.view} />
              </summary>
              <div style={{ padding: '8px 0 8px 16px' }}>
                <Body view={it.view} />
                <p style={{ margin: '10px 0 0', fontSize: 13 }}><Link href={accountPath(it.accountId, 'research')}>Open the account</Link></p>
              </div>
            </details>
          ))}
        </div>
      ) : <p style={{ ...S.muted, margin: 0 }}>No briefs yet. They arrive with the next n8n sync.</p>}
    </section>
  );
}
