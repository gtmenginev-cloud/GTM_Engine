/**
 * Numbers for engines that are static mockups in the hackathon scope (Content, Inbound, Referrals; D42). They match
 * the static screens and are shown with a "Sample data" tag. Outbound and CRM numbers on the same cards are live.
 */
export const STATIC_ENGINE_HEALTH = {
  content: { value: '7 / 12', note: 'posts this month' },
  inbound: { value: '14 leads', note: 'AI visibility 21%' },
  referrals: { value: '5 asks', note: '2 intros made' },
};
/** Coverage for the static engines, by offer code: Content, Inbound, Referrals. Outbound is computed from campaigns. */
export const STATIC_COVERAGE: Record<string, [string, string, string]> = {
  A1: ['None', 'Draft', 'None'], A2: ['Draft', 'Live', 'None'], A3: ['Live', 'Live', 'Draft'], A4: ['Live', 'Live', 'Live'],
  A5: ['None', 'None', 'None'], B1: ['None', 'Draft', 'None'], B2: ['None', 'None', 'None'], B3: ['Draft', 'Live', 'Draft'],
};
/** Inbound leads shown in the Campaign Home queue (same leads as the static Inbound screen). */
export const STATIC_INBOUND_LEADS = [{ title: 'Inbound: Corbin Health CTO via Concierge', sub: 'Fit 82 · waiting 40 min' }];

/**
 * MOCK: sample numbers on the Campaign Home and in the sidebar for the static engines (D42). Shared by those screens
 * and by Ask's `static_engines` tool, so Ask reports exactly what the screens show and says it is sample data.
 */
export const STATIC_HOME = {
  inboundLeadsCard: { value: '3 new', note: 'median wait 40 min' },
  socialThisWeek: '3 posts scheduled (CEO, Kiran, company page). 1 waiting on author approval.',
  sidebarBadges: { inbound: 3, referrals: 2 },
};
