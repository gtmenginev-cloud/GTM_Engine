import 'server-only';
import type { IncomingMail, MailProvider, OutgoingMail, SentMail } from './types';

/**
 * MOCK mail provider for local development and tests (MAIL_PROVIDER=mock). Nothing leaves the machine.
 * The UI labels every touch sent with it as "MOCK: not delivered". Replies are injected with the dev-only
 * "Simulate reply" action, which goes through the same classification path as real replies.
 */
export class MockMailProvider implements MailProvider {
  readonly name = 'mock' as const;
  async send(m: OutgoingMail): Promise<SentMail> {
    return { providerMessageId: `mock-${m.messageId}`, threadId: `mock-thread-${crypto.randomUUID()}` };
  }
  async fetchReplies(): Promise<IncomingMail[]> {
    return [];
  }
}
