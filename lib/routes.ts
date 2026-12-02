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
  outboundHome: '/outbound',
  outboundPeople: '/outbound/people',
  outboundCompanies: '/outbound/companies',
  outboundLists: '/outbound/lists',
  outboundSequences: '/outbound/sequences',
  outboundApprovals: '/outbound/approvals',
  outboundReplies: '/outbound/replies',
  outboundTasks: '/outbound/tasks',
  outboundAnalytics: '/outbound/analytics',
  outboundDeliverability: '/outbound/deliverability',
  outboundCampaigns: '/outbound/campaigns',
  /** Static mock screens link here; real links use campaignPath(). */
  outboundCampaign: '/outbound/campaigns',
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
/** Opens a company or person drawer in the Outbound workspace. */
export const workspaceCompanyPath = (id: string, tab?: string) => `/outbound/companies?open=${id}${tab ? `&tab=${tab}` : ''}`;
export const listPath = (id: string) => `/outbound/lists/${id}`;
export const sequencePath = (id: string) => `/outbound/sequences/${id}`;
export const accountPath = (id: string, tab?: string) => `/crm/accounts/${id}${tab ? `?tab=${tab}` : ''}`;
export const inboxItemPath = (artifactId: string) => `/inbox?item=${artifactId}`;
