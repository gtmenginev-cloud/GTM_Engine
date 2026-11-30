/** Route table. Dynamic records (campaign, account) are built with the helpers below. */
export const routes = {
  start: '/home',
  home: '/home',
  homeManager: '/home/manager',
  homeCampaign: '/home/campaign',
  homeContent: '/home/content',
  homeSeller: '/home/seller',
  homeLeadership: '/home/leadership',
  inbox: '/inbox',
  emailChat: '/mail',
  outboundCampaigns: '/outbound',
  /** Static mock screens link here; real links use campaignPath(). */
  outboundCampaign: '/outbound',
  outboundProspect: '/outbound/prospects',
  inbound: '/inbound',
  contentStudio: '/content',
  referrals: '/referrals',
  crmAccounts: '/crm/accounts',
  crmAccount: '/crm/accounts',
  crmPeople: '/crm/people',
  crmPipeline: '/crm/deals',
  brain: '/brain',
  brainMarket: '/brain/market',
  adminIntegrations: '/admin/integrations',
  adminGuardrails: '/admin/guardrails',
} as const;

export const campaignPath = (id: string, tab?: string) => `/outbound/${id}${tab ? `?tab=${tab}` : ''}`;
export const accountPath = (id: string, tab?: string) => `/crm/accounts/${id}${tab ? `?tab=${tab}` : ''}`;
export const inboxItemPath = (artifactId: string) => `/inbox?item=${artifactId}`;
