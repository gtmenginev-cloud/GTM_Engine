/**
 * Ask cannot send, approve, reject or edit (CLAUDE.md, DECISIONS D45, D51). Checked on the source, so a later change
 * that adds a write or imports the send/approval code fails here. The only write path is the click action
 * (lib/actions/ask-drafts.ts), which goes through storeExternalDraft (pending approval) plus one event.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
function walk(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((f) => {
    const p = join(dir, f);
    return statSync(join(root, p)).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
}
const WRITES = /\.(insert|update|upsert|delete|rpc)\s*\(/;
/** Modules that send, approve, edit, queue jobs or run the pipeline. */
const FORBIDDEN = [/@\/lib\/actions\/inbox/, /@\/lib\/mail['/]index|@\/lib\/mail'/, /@\/lib\/jobs/, /@\/lib\/pipeline/, /@\/lib\/guards/, /approveDraft|rejectDraft|editDraft|executeTouch|enqueue\(/];

test('lib/ask and the ask() action contain no database writes and do not import send, approve, edit or job code', () => {
  const files = [...walk('lib/ask'), 'lib/actions/ask.ts'];
  assert.ok(files.length >= 9);
  for (const f of files) {
    const src = read(f);
    assert.ok(!WRITES.test(src), `${f} writes to the database`);
    for (const re of FORBIDDEN) assert.ok(!re.test(src), `${f} imports or calls ${re}`);
    assert.ok(!/from '@\/lib\/drafts\/store'|storeExternalDraft\(/.test(src), `${f} must not create drafts; only the click action does`);
  }
  // The service-role client in ask() is used only as the budget meter of the LLM (spend_ledger), never for reads.
  const ask = read('lib/actions/ask.ts');
  assert.equal((ask.match(/createAdminClient\(\)/g) ?? []).length, (ask.match(/getLLM\(\{ db: createAdminClient\(\)/g) ?? []).length);
  assert.deepEqual([...ask.matchAll(/export async function (\w+)/g)].map((m) => m[1]), ['ask', 'checkAskUpdates']);
});

test('the click action only creates a pending draft through the existing pipeline and records one event', () => {
  const src = read('lib/actions/ask-drafts.ts');
  for (const re of FORBIDDEN) assert.ok(!re.test(src), `ask-drafts imports or calls ${re}`);
  assert.deepEqual([...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]), ['createAskDraft']);
  assert.match(src, /requireRole\(can\.operate\)/);
  const writes = [...src.matchAll(/\.(insert|update|upsert|delete|rpc)\s*\(/g)].map((m) => m[1]);
  assert.deepEqual(writes, ['insert']);
  assert.match(src, /insert\(\{ actor: user\.id, kind: 'ask\.draft\.created'/);
  assert.match(src, /storeExternalDraft\(admin/);

  // storeExternalDraft (shared with the MCP create_draft tool) never approves or sends: it creates a pending approval.
  const store = read('lib/drafts/store.ts');
  assert.match(store, /from\('approvals'\)\.insert\(\{ artifact_id: art\.id, approver_user_id: chain\.campaign\.owner_user_id, state: 'pending' \}\)/);
  assert.match(store, /runGuards\(db, art\.id, ver!\.id, 'draft'\)/);
  assert.ok(!/approved|touches|enqueue|send\(/.test(store));
});

test('the approval and send path still re-runs the guards (unchanged by Ask)', () => {
  const inbox = read('lib/actions/inbox.ts');
  assert.match(inbox, /export async function approveDraft[\s\S]*runGuards\(admin, art\.id, ver\.id, 'draft'/);
  assert.match(read('lib/pipeline/execute.ts'), /runGuards\(db, art\.id, ver\.id, 'send'/);
});
