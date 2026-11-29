/** Every screen in the design, keyed by a stable id. */
export const routes = {
  start: '/',
  homeManager: '/home/manager',
  homeCampaign: '/home/campaign',
  homeContent: '/home/content',
  homeSeller: '/home/seller',
  homeLeadership: '/home/leadership',
  inbox: '/inbox',
  outboundCampaigns: '/outbound',
  outboundCampaign: '/outbound/campaign',
  outboundProspect: '/outbound/prospects',
  inbound: '/inbound',
  contentStudio: '/content',
  referrals: '/referrals',
  crmAccounts: '/crm/accounts',
  crmAccount: '/crm/accounts/record',
  crmPipeline: '/crm/deals',
  brain: '/brain',
  adminIntegrations: '/admin/integrations',
} as const;

export type RouteId = keyof typeof routes;
