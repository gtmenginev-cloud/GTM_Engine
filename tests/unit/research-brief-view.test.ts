/** Brief display (PHASE_CLAUDE_RESEARCH.md section 5): reading the brief back from research answers, safe rendering. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isValidElement, type ReactNode } from 'react';
import { BriefMarkdown } from '../../components/BriefMarkdown';
import { briefFromAnswers, sourceLabel } from '../../lib/integrations/n8n/brief-view';

/** Minimal static render of host elements (react-dom/server is not available under the react-server condition). */
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function render(n: ReactNode): string {
  if (n === null || n === undefined || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return esc(String(n));
  if (Array.isArray(n)) return n.map(render).join('');
  if (!isValidElement(n)) return '';
  const { children, style: _s, ...attrs } = n.props as Record<string, unknown> & { children?: ReactNode };
  void _s;
  const a = Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(String(v))}"`).join('');
  return `<${String(n.type)}${a}>${render(children)}</${String(n.type)}>`;
}

const row = (question_key: string, value: string, retrieved_at = '2026-12-09T10:00:00Z', campaign_id = 'c1') => ({ question_key, value, retrieved_at, campaign_id });

test('briefFromAnswers: latest brief with its own campaign\'s sources and model; none without a brief', () => {
  assert.equal(briefFromAnswers([row('platform', 'x')]), null);
  const v = briefFromAnswers([
    row('account_brief', '## Old', '2026-12-01T10:00:00Z', 'c0'), row('research_model', 'old-model', '2026-12-01T10:00:00Z', 'c0'),
    row('account_brief', '## New'), row('brief_sources', 'https://a.example/x\nnot a url\nhttps://b.example'), row('research_model', 'claude-opus-5-5'),
  ]);
  assert.deepEqual(v, { brief: '## New', sources: ['https://a.example/x', 'https://b.example'], model: 'claude-opus-5-5', at: '2026-12-09T10:00:00Z', campaignId: 'c1' });
  assert.equal(briefFromAnswers([row('account_brief', 'b')])!.model, null, 'model not reported');
  assert.equal(sourceLabel('https://www.acme.example/about/'), 'acme.example/about');
});

test('BriefMarkdown: headings, bullets, bold and http links; raw HTML and other link schemes stay text', () => {
  const html = render(BriefMarkdown({
    text: '## Acme: research brief\n\n**Platform:** the portal\n\n### Contacts\n- **Avery**, CFO ([source](https://acme.example/news))\n- <img src=x onerror=alert(1)> [bad](javascript:alert(1))',
  }));
  assert.match(html, /<h3[^>]*>Acme: research brief<\/h3>/);
  assert.match(html, /<h4[^>]*>Contacts<\/h4>/);
  assert.match(html, /<strong[^>]*>Platform:<\/strong> the portal/);
  assert.match(html, /<li><strong[^>]*>Avery<\/strong>, CFO \(<a href="https:\/\/acme.example\/news" target="_blank" rel="noopener noreferrer">source<\/a>\)<\/li>/);
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'), 'HTML is escaped');
  assert.ok(!html.includes('href="javascript'), 'only http(s) links become links');
});
