import type {
  ApolloAccount, ApolloAccountSearchParams, ApolloContact, ApolloContactSearchParams, ApolloEmailerCampaign, ApolloEmailerMessage, ApolloEmailerMessageSearchParams,
  ApolloJobPosting, ApolloLabel, ApolloNewsArticle, ApolloNewsSearchParams, ApolloOpportunity, ApolloOpportunitySearchParams, ApolloOrganization,
  ApolloOrganizationSearchParams, ApolloOrganizationSearchResponse, ApolloPagination, ApolloPeopleMatchParams, ApolloPeopleMatchResponse, ApolloPeopleSearchParams,
  ApolloPeopleSearchResponse, ApolloPhoneCall, ApolloPhoneCallSearchParams, ApolloReportRequest, ApolloReportResponse, ApolloSequenceEvent, ApolloSequenceSearchParams,
  ApolloTask, ApolloTaskSearchParams,
} from './types';

/**
 * One method per documented Apollo endpoint, returning that endpoint's response shape (types.ts). Screens never call this
 * directly: lib/outbound/workspace maps it to row types. Credits are from docs.apollo.io/docs/api-pricing (2 Dec 2026).
 *
 * This is separate from lib/providers/people/apollo.ts, the real client behind the campaign flow (company search and
 * enrichment with budget checks). The live implementation of this interface should reuse that client's budget checks.
 */
export interface ApolloProvider {
  readonly mode: 'mock' | 'live';

  /** POST /mixed_people/api_search · 0 credits */
  searchPeople(params: ApolloPeopleSearchParams): Promise<ApolloPeopleSearchResponse>;
  /** POST /people/match · 1 credit (email), +8 when a phone is returned */
  matchPerson(params: ApolloPeopleMatchParams): Promise<ApolloPeopleMatchResponse>;
  /** POST /mixed_companies/search · 1 credit per page */
  searchOrganizations(params: ApolloOrganizationSearchParams): Promise<ApolloOrganizationSearchResponse>;
  /** GET /organizations/enrich · 1 credit */
  enrichOrganization(params: { domain: string }): Promise<{ organization: ApolloOrganization | null }>;
  /** GET /organizations/{organization_id}/job_postings · 1 credit per page */
  getJobPostings(params: { organization_id: string; page?: number; per_page?: number }): Promise<{ organization_job_postings: ApolloJobPosting[] }>;
  /** POST /news_articles/search · 1 credit per page */
  searchNews(params: ApolloNewsSearchParams): Promise<{ pagination: ApolloPagination; news_articles: ApolloNewsArticle[] }>;

  // Records in our own Apollo account: 0 credits
  /** POST /accounts/search */
  searchAccounts(params: ApolloAccountSearchParams): Promise<{ pagination: ApolloPagination; accounts: ApolloAccount[] }>;
  /** POST /contacts/search */
  searchContacts(params: ApolloContactSearchParams): Promise<{ pagination: ApolloPagination; contacts: ApolloContact[] }>;
  /** GET /opportunities/search */
  searchOpportunities(params: ApolloOpportunitySearchParams): Promise<{ pagination: ApolloPagination; opportunities: ApolloOpportunity[] }>;
  /** GET /labels (returns a bare array) */
  getLabels(): Promise<ApolloLabel[]>;

  /** POST /emailer_campaigns/search */
  searchSequences(params: ApolloSequenceSearchParams): Promise<{ pagination: ApolloPagination; emailer_campaigns: ApolloEmailerCampaign[] }>;
  /** POST /emailer_campaigns/activity_feed */
  getContactSequenceActivity(params: { contact_id: string; sequence_id?: string; per_page?: number }): Promise<{ contact_id: string; events: ApolloSequenceEvent[] }>;
  /** GET /emailer_messages/search. The docs example has no `pagination` object. */
  searchEmailerMessages(params: ApolloEmailerMessageSearchParams): Promise<{ emailer_messages: ApolloEmailerMessage[] }>;
  /** POST /tasks/search */
  searchTasks(params: ApolloTaskSearchParams): Promise<{ pagination: ApolloPagination; tasks: ApolloTask[] }>;
  /** GET /phone_calls/search */
  searchCalls(params: ApolloPhoneCallSearchParams): Promise<{ pagination: ApolloPagination; phone_calls: ApolloPhoneCall[] }>;
  /** POST /reports/sync_report */
  syncReport(request: ApolloReportRequest): Promise<ApolloReportResponse>;
}
