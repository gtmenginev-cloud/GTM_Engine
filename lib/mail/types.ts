export type OutgoingMail = { from: string; fromName: string; to: string; subject: string; text: string; messageId: string; inReplyTo?: string | null; threadId?: string | null };
export type SentMail = { providerMessageId: string; threadId: string | null };
export type IncomingMail = { providerMessageId: string; from: string; subject: string; receivedAt: string; text: string };

/** One interface, two real adapters (DECISIONS D4, D11) and a MOCK for local runs. */
export interface MailProvider {
  readonly name: 'gmail' | 'graph' | 'mock';
  send(m: OutgoingMail): Promise<SentMail>;
  /** Messages received in the thread of a sent message, newest last, excluding our own. */
  fetchReplies(sent: { threadId: string | null; subject: string; sentAt: string; ourAddress: string }): Promise<IncomingMail[]>;
}
