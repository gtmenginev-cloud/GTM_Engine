/** Only roles that operate outbound may start n8n stages or add vendors (PHASE_N8N_BRIDGE.md section 7). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { can } from '../../lib/auth/roles';

const src = readFileSync(join(import.meta.dirname, '..', '..', 'lib', 'actions', 'n8n.ts'), 'utf8');
const body = (fn: string) => src.slice(src.indexOf(`export async function ${fn}`), src.indexOf('\n}\n', src.indexOf(`export async function ${fn}`)));

test('run stage and add vendors check can.operate on the server before anything else', () => {
  for (const fn of ['runN8nStage', 'addN8nVendors']) {
    const b = body(fn);
    assert.match(b, /^[^]*?try \{\s*const user = await requireRole\(can\.operate\);/, fn);
    assert.ok(b.indexOf('requireRole(can.operate)') < b.indexOf('n8nClient()'), `${fn}: role check before the n8n call`);
  }
  assert.match(body('loadN8nStatus'), /requireRole\(can\.isMember\)/);
});

test('who can operate: admin, manager, campaigns, content; not seller, leadership, design or contributor', () => {
  for (const r of ['admin', 'manager', 'campaigns', 'content'] as const) assert.equal(can.operate([r]), true, r);
  for (const r of ['seller', 'leadership', 'design', 'contributor'] as const) assert.equal(can.operate([r]), false, r);
});

test('the panel shows Run stage and Add vendors only to operators', () => {
  const panel = readFileSync(join(import.meta.dirname, '..', '..', 'components', 'outbound', 'VendorDisplacementPanel.tsx'), 'utf8');
  const gate = panel.indexOf('{canOperate ? (');
  assert.ok(gate > 0 && gate < panel.indexOf('Run a stage') && gate < panel.indexOf('Add vendors</h2>'));
  assert.match(readFileSync(join(import.meta.dirname, '..', '..', 'app', '(app)', 'outbound', '[id]', 'page.tsx'), 'utf8'), /<VendorDisplacementPanel canOperate=\{operate\} \/>/);
});
