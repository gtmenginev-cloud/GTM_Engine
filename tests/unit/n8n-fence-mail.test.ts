/** Gmail part of the real-data fence (D65): which mails refer to an email sent for a real (n8n) draft. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mailRefs, normMessageId, refersToRealMail } from '../../lib/integrations/n8n/fence-mail';

test('mail references collect Message-ID, In-Reply-To and References, normalised', () => {
  assert.deepEqual(mailRefs({ messageId: '<gtm-AAA@indexnine.example>', inReplyTo: '', references: '<x@y.example> <gtm-AAA@indexnine.example>' }), ['gtm-aaa@indexnine.example', 'x@y.example']);
  assert.deepEqual(mailRefs({}), []);
  assert.equal(normMessageId(' <A@B.example> '), 'a@b.example');
});

test('a redirected copy or a reply quoting a real touch is fenced; other mail is not', () => {
  const real = new Set(['gtm-real-1@indexnine.example']);
  assert.equal(refersToRealMail(mailRefs({ messageId: '<gtm-real-1@indexnine.example>' }), real), true, 'the redirected copy itself');
  assert.equal(refersToRealMail(mailRefs({ messageId: '<r@mail.example>', inReplyTo: '<gtm-real-1@indexnine.example>' }), real), true, 'a reply to it');
  assert.equal(refersToRealMail(mailRefs({ messageId: '<r@mail.example>', references: '<a@b.example> <GTM-REAL-1@indexnine.example>' }), real), true, 'a later message in the thread');
  assert.equal(refersToRealMail(mailRefs({ messageId: '<synthetic@mail.example>' }), real), false);
});
