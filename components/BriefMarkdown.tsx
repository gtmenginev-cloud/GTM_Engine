import type { ReactNode } from 'react';

/**
 * A small, safe renderer for the research brief's markdown: "##" and "###" headings, "- " bullets, paragraphs,
 * **bold** and [text](http-url) links. Builds React elements only (no raw HTML), so model-written text can never
 * inject markup. Anything else shows as plain text.
 */
const INLINE = /(\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/g;

function inline(text: string, key: string): ReactNode[] {
  return text.split(INLINE).filter(Boolean).map((part, i) => {
    const bold = /^\*\*([^*\n]+)\*\*$/.exec(part);
    if (bold) return <strong key={`${key}-${i}`} style={{ color: 'var(--color-heading)' }}>{bold[1]}</strong>;
    const link = /^\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(part);
    if (link) return <a key={`${key}-${i}`} href={link[2]} target="_blank" rel="noopener noreferrer">{link[1]}</a>;
    return part;
  });
}

export function BriefMarkdown({ text, headingLevel = 3 }: { text: string; headingLevel?: 3 | 4 }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let para: string[] = [];
  const H = (`h${headingLevel}` as const);
  const H2 = (`h${Math.min(headingLevel + 1, 6)}` as 'h4' | 'h5');
  const flush = () => {
    if (para.length) { const k = `p${blocks.length}`; blocks.push(<p key={k} style={{ margin: '0 0 8px' }}>{inline(para.join(' '), k)}</p>); para = []; }
    if (list.length) { const k = `l${blocks.length}`; blocks.push(<ul key={k} style={{ margin: '0 0 8px', paddingLeft: 18 }}>{list.map((li, i) => <li key={i}>{inline(li, `${k}-${i}`)}</li>)}</ul>); list = []; }
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    if (h) {
      flush();
      const k = `h${blocks.length}`;
      const Tag = h[1] === '##' ? H : H2;
      blocks.push(<Tag key={k} style={{ font: '600 14px Inter,sans-serif', color: 'var(--color-heading)', margin: '12px 0 6px' }}>{inline(h[2], k)}</Tag>);
    } else if (/^\s*[-*]\s+/.test(line)) {
      if (para.length) flush();
      list.push(line.replace(/^\s*[-*]\s+/, ''));
    } else if (!line.trim()) flush();
    else { if (list.length) flush(); para.push(line.trim()); }
  }
  flush();
  return <div style={{ fontSize: 13, lineHeight: '20px' }}>{blocks}</div>;
}
