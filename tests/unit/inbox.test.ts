import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chatLabelName, emailChatAllowed, findLabelId } from '../../lib/mail/inbox-query';

test('email chat reads only the label, with a safe default', () => {
  assert.equal(chatLabelName(undefined), 'gtm-test');
  assert.equal(chatLabelName('  '), 'gtm-test');
  assert.equal(chatLabelName('demo/synthetic'), 'demo/synthetic');
});

test('a label setting cannot widen the search', () => {
  for (const bad of ['x OR in:anywhere', 'a} {in:inbox', '-label', 'a:b', '"q"']) assert.throws(() => chatLabelName(bad), /GMAIL_CHAT_LABEL/);
});

test('the label is matched by exact name only', () => {
  const labels = [{ id: 'INBOX', name: 'INBOX' }, { id: 'L1', name: 'gtm test' }, { id: 'L2', name: 'GTM-TEST' }, { id: 'L3', name: 'gtm-test' }];
  assert.equal(findLabelId(labels, 'gtm-test'), 'L3');
  assert.equal(findLabelId(labels.slice(0, 3), 'gtm-test'), null);
});

// Prompt and source tests for email moved to tests/unit/ask-core.test.ts (DECISIONS D45).

test('email chat access: switch, allowlist, shared demo accounts', () => {
  const me = 'Tester@Example.com';
  assert.equal(emailChatAllowed({}, me), false);
  assert.equal(emailChatAllowed({ EMAIL_CHAT_ENABLED: 'true' }, me), true);
  assert.equal(emailChatAllowed({ EMAIL_CHAT_ENABLED: 'true', PASSWORD_LOGIN: 'true' }, 'dev.campaigns@indexnine.com'), false);
  const listed = { EMAIL_CHAT_ENABLED: 'true', PASSWORD_LOGIN: 'true', EMAIL_CHAT_USERS: ' tester@example.com , other@example.com' };
  assert.equal(emailChatAllowed(listed, me), true);
  assert.equal(emailChatAllowed(listed, 'dev.campaigns@indexnine.com'), false);
  assert.equal(emailChatAllowed(listed, null), false);
  assert.equal(emailChatAllowed({ ...listed, EMAIL_CHAT_ENABLED: 'false' }, me), false);
});

test('mail scope: label by default; inbox only with GEMINI_PAID=true, otherwise label with a reason', async () => {
  const { resolveMailScope, listParams, scopeNotice } = await import('../../lib/mail/inbox-query');
  assert.deepEqual(resolveMailScope({}), { scope: 'label', label: 'gtm-test' });
  const fallback = resolveMailScope({ GMAIL_CHAT_SCOPE: 'inbox' });
  assert.equal(fallback.scope, 'label');
  assert.match(fallback.reason!, /GEMINI_PAID=true/);
  assert.equal(resolveMailScope({ GMAIL_CHAT_SCOPE: 'inbox', GEMINI_PAID: 'yes' }).scope, 'label');
  assert.equal(resolveMailScope({ GMAIL_CHAT_SCOPE: 'inbox', GEMINI_PAID: 'true' }).scope, 'inbox');
  assert.match(resolveMailScope({ GMAIL_CHAT_SCOPE: 'everything' }).reason!, /must be "label" or "inbox"/);
  assert.match(scopeNotice(fallback), /GEMINI_PAID=true.*synthetic data only/s);

  assert.equal(listParams('inbox', 'L3').toString(), 'labelIds=INBOX&maxResults=10&includeSpamTrash=false');
  assert.equal(listParams('label', 'L3').toString(), 'labelIds=L3&maxResults=10&includeSpamTrash=false');
});
