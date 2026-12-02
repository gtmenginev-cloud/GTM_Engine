/** MOCK: deterministic ids that look like Apollo's 24-character hex ids, and dates relative to today so the demo never looks stale. */
const KIND = { org: 'a1', person: 'b2', contact: 'c3', account: 'd4', sequence: 'e5', step: 'e6', template: 'e7', touch: 'e8', message: 'f1', task: 'f2', call: 'f3', deal: 'f4', label: 'f5', job: 'f6', news: 'f7', status: 'f8' } as const;
export const mockId = (kind: keyof typeof KIND, n: number) => `6b0c${KIND[kind]}${'0'.repeat(14)}${n.toString(16).padStart(4, '0')}`;

const DAY = 864e5;
/** ISO time `days` before now (negative is the future), at a fixed working hour in UTC. */
export function daysAgo(days: number, hour = 14, now = new Date()) {
  const d = new Date(now.getTime() - days * DAY);
  d.setUTCHours(hour, (Math.abs(Math.round(days)) * 7) % 60, 0, 0);
  // Today's fixed hour may still be ahead of the clock; past events must stay in the past.
  return new Date(days >= 0 ? Math.min(d.getTime(), now.getTime() - 5 * 60_000) : d.getTime()).toISOString();
}
