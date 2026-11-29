import 'server-only';
import { GmailProvider } from './gmail';
import { GraphProvider } from './graph';
import { MockMailProvider } from './mock';
import type { MailProvider } from './types';

export function mailProvider(kind = process.env.MAIL_PROVIDER ?? 'gmail'): MailProvider {
  if (kind === 'graph') return new GraphProvider();
  if (kind === 'mock') return new MockMailProvider();
  return new GmailProvider();
}

/**
 * Hackathon safety (D35): every send goes to TEST_RECIPIENT_MAILBOX, never to the real contact.
 * Without it set, sending refuses to run. Turn off only with ALLOW_REAL_RECIPIENTS=true after the hackathon.
 */
export function deliveryAddress(intended: string): { to: string; redirected: boolean } {
  if (process.env.ALLOW_REAL_RECIPIENTS === 'true') return { to: intended, redirected: false };
  const test = process.env.TEST_RECIPIENT_MAILBOX;
  if (!test) throw new Error('TEST_RECIPIENT_MAILBOX is not set. Sends go only to the test mailbox during the hackathon.');
  return { to: test, redirected: true };
}

export function senderAddress(mailboxAddress: string) {
  return process.env.TEST_SENDER_MAILBOX || mailboxAddress;
}
