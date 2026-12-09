/**
 * D72: the Claude Pro token (a claude.ai login) is used only by the local research worker under scripts/. Nothing the
 * Next.js app builds may import the Agent SDK, read CLAUDE_CODE_OAUTH_TOKEN, or import the worker's folder.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

const ROOT = join(import.meta.dirname, '..', '..');
const APP_ROOTS = ['app', 'lib', 'components', 'proxy.ts', 'next.config.ts'];

function files(p: string): string[] {
  const abs = join(ROOT, p);
  if (statSync(abs).isFile()) return [abs];
  return readdirSync(abs, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(p, e.name)) : /\.(ts|tsx|js|mjs)$/.test(e.name) ? [join(abs, e.name)] : []));
}

test('no app code imports the Agent SDK, reads CLAUDE_CODE_OAUTH_TOKEN, or imports the local worker', () => {
  const offenders: string[] = [];
  for (const f of APP_ROOTS.flatMap(files)) {
    const src = readFileSync(f, 'utf8');
    if (/@anthropic-ai\/claude-agent-sdk|CLAUDE_CODE_OAUTH_TOKEN|scripts\/n8n\/research/.test(src)) offenders.push(relative(ROOT, f));
  }
  assert.deepEqual(offenders, []);
});

test('the Agent SDK is a dev dependency only (never part of a production install)', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies?.['@anthropic-ai/claude-agent-sdk'], undefined);
  assert.ok(pkg.devDependencies?.['@anthropic-ai/claude-agent-sdk']);
});
