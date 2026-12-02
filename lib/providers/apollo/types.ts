/**
 * Apollo REST API types. Field names are copied from the parameter lists and example responses on docs.apollo.io (read
 * 2 Dec 2026; the reference page is named above each type). Only fields a screen or the mock uses are listed, so these are
 * subsets of the real objects, never additions to them. Query parameters that Apollo writes with a `[]` suffix or as
 * `name[min]` are plain arrays or `{ min, max }` here; the live client adds the suffixes.
 */

export type ApolloPagination = { page: number; per_page: number; total_entries: number; total_pages: number };
export type ApolloRange = { min?: number; max?: number };
/** `person_seniorities[]` options, reference/people-api-search. */
export type ApolloSeniority = 'owner' | 'founder' | 'c_suite' | 'partner' | 'vp' | 'head' | 'director' | 'manager' | 'senior' | 'entry' | 'intern';
/** `contact_email_status[]` options, reference/people-api-search. */
export type ApolloEmailStatusFilter = 'verified' | 'unverified' | 'likely to engage' | 'unavailable';

// ---------------------------------------------------------------------------------------------------------------- People

/** POST /mixed_people/api_search (0 credits, per_page up to 100). No sort and no department parameter exist. */
export type ApolloPeopleSearchParams = {
  person_titles?: string[];
  include_similar_titles?: boolean;
  q_keywords?: string;
  q_person_name?: string;
  person_locations?: string[];
  person_seniorities?: ApolloSeniority[];
  /** Company headquarters, not where the person lives. */
  organization_locations?: string[];
  /** Exact, lowercase Apollo industry names. */
  organization_industries?: string[];
  q_organization_domains_list?: string[];
  contact_email_status?: ApolloEmailStatusFilter[];
  organization_ids?: string[];
  /** Each range is "min,max", for example "50,200". */
  organization_num_employees_ranges?: string[];
  revenue_range?: ApolloRange;
  page?: number;
  per_page?: number;
};

/** One hit of POST /mixed_people/api_search. Flags only: no email, phone, seniority, department or location text. */
export type ApolloPersonSearchHit = {
  id: string;
  first_name: string;
  last_name_obfuscated: string | null;
  title: string | null;
  last_refreshed_at: string | null;
  has_email: boolean;
  has_city: boolean;
  has_state: boolean;
  has_country: boolean;
  /** The docs example returns the string "Yes". */
  has_direct_phone: string | null;
  organization: {
    name: string;
    has_industry: boolean;
    has_phone: boolean;
    has_city: boolean;
    has_state: boolean;
    has_country: boolean;
    has_zip_code: boolean;
    has_revenue: boolean;
    has_employee_count: boolean;
  } | null;
};
export type ApolloPeopleSearchResponse = { total_entries: number; people: ApolloPersonSearchHit[] };

/** POST /people/match: 1 credit for email or demographics, 8 more when a phone is returned (docs/api-pricing). */
export type ApolloPeopleMatchParams = { id: string; reveal_personal_emails?: boolean; reveal_phone_number?: boolean; webhook_url?: string; poll_only?: boolean };

export type ApolloPhoneNumber = { raw_number: string; sanitized_number: string; type: string | null; position: number; status: string | null };

/** `person` in the POST /people/match response. */
export type ApolloPerson = {
  id: string;
  first_name: string;
  last_name: string;
  name: string;
  linkedin_url: string | null;
  title: string | null;
  headline: string | null;
  email: string | null;
  email_status: string | null;
  organization_id: string | null;
  match_confidence: string | null;
  state: string | null;
  city: string | null;
  country: string | null;
  contact_id?: string | null;
  contact?: ApolloContact | null;
  revealed_for_current_team?: boolean;
  organization?: ApolloOrganization | null;
  departments: string[];
  subdepartments: string[];
  functions: string[];
  seniority: string | null;
};
/** Phone numbers arrive asynchronously: the first response only says `phone_enrichment.status: "pending"`. */
export type ApolloPeopleMatchResponse = { person: ApolloPerson | null; phone_enrichment?: { request_id: string; status: string; message: string }; request_id?: string };

// --------------------------------------------------------------------------------------------------------- Organizations

/** POST /mixed_companies/search (1 credit per page). */
export type ApolloOrganizationSearchParams = {
  q_organization_name?: string;
  q_organization_domains_list?: string[];
  organization_ids?: string[];
  organization_locations?: string[];
  organization_industries?: string[];
  organization_num_employees_ranges?: string[];
  revenue_range?: ApolloRange;
  currently_using_any_of_technology_uids?: string[];
  q_organization_keyword_tags?: string[];
  page?: number;
  per_page?: number;
};

/** One organization in the search response. Headcount, industry and revenue come only from enrichment. */
export type ApolloOrganizationSummary = {
  id: string;
  name: string;
  website_url: string | null;
  linkedin_url: string | null;
  primary_domain: string | null;
  phone: string | null;
  founded_year: number | null;
  logo_url: string | null;
  owned_by_organization_id: string | null;
};
export type ApolloOrganizationSearchResponse = { pagination: ApolloPagination; accounts: ApolloAccount[]; organizations: ApolloOrganizationSummary[] };

/** GET /organizations/enrich (1 credit per company). */
export type ApolloOrganization = ApolloOrganizationSummary & {
  industry: string | null;
  industries: string[];
  secondary_industries: string[];
  keywords: string[];
  estimated_num_employees: number | null;
  raw_address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  short_description: string | null;
  annual_revenue_printed: string | null;
  annual_revenue: number | null;
  total_funding: number | null;
  total_funding_printed: string | null;
  latest_funding_round_date: string | null;
  latest_funding_stage: string | null;
  technology_names: string[];
  current_technologies: { uid: string; name: string; category: string }[];
  departmental_head_count: Record<string, number>;
  organization_headcount_six_month_growth: number | null;
  organization_headcount_twelve_month_growth: number | null;
};

/** GET /organizations/{organization_id}/job_postings (1 credit per page). */
export type ApolloJobPosting = { id: string; title: string; url: string; city: string | null; state: string | null; country: string | null; last_seen_at: string; posted_at: string };

/** POST /news_articles/search (1 credit per page). */
export type ApolloNewsSearchParams = { organization_ids: string[]; categories?: string[]; published_at?: { min?: string; max?: string }; page?: number; per_page?: number };
export type ApolloNewsArticle = { id: string; url: string; domain: string; title: string; snippet: string; organization_ids: string[]; published_at: string; event_categories: string[] };

// ------------------------------------------------------------------------------------------ Accounts, contacts, deals, lists

/** POST /accounts/search: companies saved in our Apollo account. */
export type ApolloAccountSearchParams = { q_organization_name?: string; account_stage_ids?: string[]; account_label_ids?: string[]; page?: number; per_page?: number };
export type ApolloAccount = {
  id: string;
  domain: string | null;
  name: string;
  organization_id: string | null;
  account_stage_id: string | null;
  label_ids: string[];
  source: string | null;
  owner_id: string | null;
  created_at: string;
  phone: string | null;
  num_contacts: number;
  last_activity_date: string | null;
};

/** Element of `contact_campaign_statuses`, reference/add-contacts-to-sequence. */
export type ApolloContactCampaignStatus = {
  id: string;
  emailer_campaign_id: string;
  inactive_reason: string | null;
  status: string;
  added_at: string;
  finished_at: string | null;
  paused_at: string | null;
  failure_reason: string | null;
  current_step_id: string | null;
  current_step_position: number | null;
};

/** POST /contacts/search: people saved in our Apollo account. */
export type ApolloContactSearchParams = { q_keywords?: string; contact_stage_ids?: string[]; contact_label_ids?: string[]; page?: number; per_page?: number };
export type ApolloContact = {
  id: string;
  first_name: string;
  last_name: string;
  name: string;
  linkedin_url: string | null;
  title: string | null;
  contact_stage_id: string | null;
  owner_id: string | null;
  person_id: string | null;
  organization_id: string | null;
  organization_name: string | null;
  account_id: string | null;
  present_raw_address: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
  last_activity_date: string | null;
  emailer_campaign_ids: string[];
  label_ids: string[];
  email: string | null;
  email_status: string | null;
  email_unsubscribed: boolean | null;
  sanitized_phone: string | null;
  phone_numbers: ApolloPhoneNumber[];
  contact_campaign_statuses: ApolloContactCampaignStatus[];
};

/** GET /opportunities/search. Apollo calls deals opportunities. */
export type ApolloOpportunitySearchParams = { q_opportunity_name?: string; account_ids?: string[]; opportunity_is_closed?: boolean; page?: number; per_page?: number };
export type ApolloOpportunity = {
  id: string;
  owner_id: string | null;
  amount: number | null;
  closed_date: string | null;
  account_id: string | null;
  is_closed: boolean;
  is_won: boolean | null;
  name: string;
  stage_name: string | null;
  opportunity_stage_id: string | null;
  created_at: string;
  next_step: string | null;
  next_step_date: string | null;
  deal_probability: number | null;
  forecast_category: string | null;
  last_activity_date: string | null;
};

/** GET /labels: every list. `modality` says what it holds. */
export type ApolloLabel = { id: string; name: string; modality: 'contacts' | 'accounts' | 'emailer_campaigns'; cached_count: number; created_at: string; updated_at: string; user_id: string | null };

// -------------------------------------------------------------------------------------------------------------- Sequences

/** POST /emailer_campaigns/search. Apollo calls sequences emailer campaigns. Rates are 0 to 1. */
export type ApolloEmailerCampaign = {
  id: string;
  name: string;
  archived: boolean;
  active: boolean;
  created_at: string;
  last_used_at: string | null;
  user_id: string | null;
  label_ids: string[];
  num_steps: number;
  max_emails_per_day: number | null;
  mark_finished_if_reply: boolean | null;
  unique_scheduled: number;
  unique_delivered: number;
  unique_bounced: number;
  unique_replied: number;
  unique_demoed: number;
  unique_unsubscribed: number;
  bounce_rate: number;
  reply_rate: number;
  demo_rate: number;
};
export type ApolloSequenceSearchParams = { q_name?: string; page?: number; per_page?: number };

/** Step types accepted and returned by POST /sequences. */
export type ApolloStepType = 'auto_email' | 'manual_email' | 'call' | 'action_item' | 'linkedin_step_connect' | 'linkedin_step_message' | 'linkedin_step_view_profile' | 'linkedin_step_interact_post';
export type ApolloEmailerStep = {
  id: string;
  emailer_campaign_id: string;
  position: number;
  /** How long to wait after the previous step. */
  wait_time: number;
  wait_mode: 'minute' | 'hour' | 'day';
  type: ApolloStepType;
  note: string | null;
  priority: 'high' | 'medium' | 'low' | null;
  auto_skip_in_x_days: number | null;
  counts: { active: number; paused: number; finished: number; bounced: number; spam_blocked: number; hard_bounced: number; not_sent: number };
};
export type ApolloEmailerTouch = { id: string; emailer_step_id: string; emailer_template_id: string; status: 'approved' | 'to_be_reviewed'; type: 'new_thread' | 'reply_to_thread'; include_signature: boolean };
export type ApolloEmailerTemplate = { id: string; subject: string | null; body_text: string | null; body_html: string | null };
/**
 * Response body of POST /sequences and PUT /sequences/{id}. The docs list no endpoint that reads the steps of an existing
 * sequence, so screens get this object from WorkspaceSource, not from ApolloProvider.
 */
export type ApolloSequenceDetail = { emailer_campaign: ApolloEmailerCampaign; emailer_steps: ApolloEmailerStep[]; emailer_touches: ApolloEmailerTouch[]; emailer_templates: ApolloEmailerTemplate[] };

/** POST /emailer_campaigns/activity_feed. Event types shown in the docs example. */
export type ApolloSequenceEvent = { type: 'enrolled' | 'paused' | 'replied' | 'completed' | 'removed'; occurred_at: string; sequence_id: string; sequence_name: string; step_position?: number; emailer_message_id?: string; reason?: string };

// ------------------------------------------------------------------------------------------------- Emails, tasks and calls

/** `emailer_message_reply_classes[]` options, reference/search-for-outreach-emails. */
export type ApolloReplyClass = 'willing_to_meet' | 'follow_up_question' | 'person_referral' | 'out_of_office' | 'already_left_company_or_not_right_person' | 'not_interested' | 'unsubscribe' | 'none_of_the_above';
/** GET /emailer_messages/search. */
export type ApolloEmailerMessageSearchParams = { emailer_campaign_ids?: string[]; q_keywords?: string; emailer_message_reply_classes?: ApolloReplyClass[]; page?: number; per_page?: number };
export type ApolloEmailerMessage = {
  id: string;
  user_id: string | null;
  status: string;
  to_name: string | null;
  to_email: string | null;
  from_email: string | null;
  from_name: string | null;
  subject: string | null;
  body_text: string | null;
  due_at: string | null;
  completed_at: string | null;
  created_at: string;
  emailer_campaign_id: string | null;
  emailer_step_id: string | null;
  campaign_name: string | null;
  campaign_position: number | null;
  contact_id: string | null;
  account_id: string | null;
  bounce: boolean | null;
  spam_blocked: boolean | null;
  replied: boolean | null;
  reply_class: ApolloReplyClass | null;
  demoed: boolean | null;
  not_sent_reason: string | null;
};

/** Task types, reference/create-a-task. */
export type ApolloTaskType = 'call' | 'outreach_manual_email' | 'linkedin_step_connect' | 'linkedin_step_message' | 'linkedin_step_view_profile' | 'linkedin_step_interact_post' | 'action_item';
/** POST /tasks/search. */
export type ApolloTask = {
  id: string;
  user_id: string | null;
  emailer_campaign_id: string | null;
  created_at: string;
  completed_at: string | null;
  skipped_at: string | null;
  due_at: string;
  due_date: string;
  type: ApolloTaskType;
  priority: 'high' | 'medium' | 'low';
  status: 'scheduled' | 'completed' | 'skipped';
  title: string | null;
  note: string | null;
  contact_id: string | null;
  person_id: string | null;
  account_id: string | null;
  organization_id: string | null;
  opportunity_id: string | null;
};
export type ApolloTaskSearchParams = { sort_by_field?: 'task_due_at' | 'task_priority'; page?: number; per_page?: number };

/** GET /phone_calls/search. */
export type ApolloPhoneCall = {
  id: string;
  user_id: string | null;
  account_id: string | null;
  contact_id: string | null;
  inbound: boolean;
  start_time: string;
  end_time: string | null;
  status: string;
  note_text: string;
  phone_call_outcome_id: string | null;
};
export type ApolloPhoneCallSearchParams = { q_keywords?: string; page?: number; per_page?: number };

// -------------------------------------------------------------------------------------------------------------- Analytics

/** Metric and group names from reference/sync-report-metrics. `percent_*` metrics are 0 to 1. */
export type ApolloReportMetric = 'num_emails_sent' | 'num_emails_replied' | 'num_emails_bounced' | 'num_all_meetings_scheduled_via_email';
export type ApolloReportDimension = 'emailer_campaign_id' | 'smart_datetime_week';
/** POST /reports/sync_report. */
export type ApolloReportRequest = {
  metrics: { value: ApolloReportMetric; smart_datetime_reference: 'activity_datetime'; smart_user_id_reference: 'user_id' }[];
  group_by: { name: ApolloReportDimension; limit?: number }[];
  pivot_group_by?: { name: ApolloReportDimension; limit?: number }[];
  sorts: { asc: boolean; metric?: { value: ApolloReportMetric } }[];
  filters: { emailer_campaign_ids?: string[] };
  group_by_totals_selected: boolean;
  pivot_group_by_totals_selected: boolean;
  date_ranges: { modality: 'last_30_days' | 'last_3_months' | 'all_time' }[];
};
export type ApolloReportBucket = { key: string; readable_key: string } & Partial<Record<ApolloReportMetric, number>>;
export type ApolloReportResponse = { response: { table_response: Partial<Record<ApolloReportDimension, { buckets: ApolloReportBucket[] }>> } };
