/**
 * Compliance footer: unsubscribe line and postal address are always added (GUARDRAILS "Region policy").
 * MOCK: the postal address is a placeholder until the team confirms the registered address to use.
 */
export const FOOTER_MARKER = '\n\n--\n';

export const POSTAL_ADDRESS = process.env.SENDER_POSTAL_ADDRESS || 'Indexnine Technologies · postal address to be confirmed (MOCK)';

export function footer(senderName: string) {
  return `${FOOTER_MARKER}${senderName}, Indexnine Technologies\n${POSTAL_ADDRESS}\nNot relevant? Reply "unsubscribe" and we will not email you again.`;
}

/** Regions with a written sending policy. Others fail the region-policy guard until someone adds one. */
export const REGION_POLICIES: Record<string, { law: string; coldEmailAllowed: boolean }> = {
  US: { law: 'CAN-SPAM', coldEmailAllowed: true },
  UK: { law: 'UK GDPR / PECR (B2B corporate subscribers)', coldEmailAllowed: true },
  EU: { law: 'GDPR legitimate interest (B2B)', coldEmailAllowed: true },
  APAC: { law: 'Spam Act 2003 (AU): consent required', coldEmailAllowed: false },
  Canada: { law: 'CASL: express or implied consent required', coldEmailAllowed: false },
};

export function regionKey(region: string | null, country: string | null): string | null {
  const r = (region ?? '').toLowerCase();
  const c = (country ?? '').toLowerCase();
  if (r.startsWith('us') || /united states|^usa?$/.test(c)) return 'US';
  if (r === 'uk' || c === 'united kingdom') return 'UK';
  if (r === 'eu' || ['germany', 'france', 'netherlands', 'spain', 'italy', 'ireland', 'sweden'].includes(c)) return 'EU';
  if (r === 'canada' || c === 'canada') return 'Canada';
  if (r === 'apac' || c === 'australia') return 'APAC';
  return null;
}
