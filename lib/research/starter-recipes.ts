import type { QuestionOverride, RecipeOverrides } from './schema';

/**
 * Starter recipes from docs/RESEARCH_ENGINE.md "Starter recipes to seed".
 * Used by the seed generator; after seeding, recipes are edited in the app (configuration, not code).
 */

export const OUTSYSTEMS_OFFER_RECIPE: { questions: QuestionOverride[]; overrides: RecipeOverrides } = {
  overrides: {
    regions: ['US'],
    employees: { min: 50, max: 500 },
    employees_outside_us: { min: 50, max: 1000 },
    revenue_usd: { min: 50_000_000, max: 500_000_000 },
    personas: ['CTO', 'CIO', 'VP Engineering', 'Director Engineering', 'Head of IT', 'CFO'],
    exclusions: ['IT services', 'Competitor', 'Government', 'NGO'],
    signal_max_age_days: 60,
  },
  questions: [
    {
      key: 'runs_outsystems',
      label: 'Runs OutSystems?',
      question: 'Does this company run OutSystems?',
      why: ['gate:icp_fit', 'personalization:layer3'],
      answer_type: 'enum',
      enum_values: ['Confirmed', 'Likely', 'No', 'Unknown'],
      sources: [
        { kind: 'apollo_field', field: 'technologies' },
        { kind: 'firecrawl_scrape', target: 'careers_page' },
        { kind: 'firecrawl_search', query_template: '"{company}" OutSystems jobs' },
      ],
      extraction_instruction:
        'Answer Confirmed, Likely, No or Unknown. Confirmed needs a sentence that names OutSystems as in use at this company. Likely if job posts ask for OutSystems skills. Quote the exact sentence that proves it and return its URL.',
      pass_rule: { in: ['Confirmed', 'Likely'] },
      stage: 1,
      ttl_days: 90,
      est_credits: { firecrawl: 3, apollo: 0 },
    },
    {
      key: 'app_estate_size',
      label: 'App estate',
      question: 'Approximately how many OutSystems apps or modules do they run?',
      why: ['personalization:layer2'],
      answer_type: 'text',
      sources: [{ kind: 'firecrawl_search', query_template: '"{company}" OutSystems applications modules' }],
      extraction_instruction: 'Give an approximate count or range of apps or modules if stated. Otherwise Unknown. Quote the sentence.',
      stage: 2,
      ttl_days: 180,
      est_credits: { firecrawl: 2, apollo: 0 },
    },
    {
      key: 'licence_renewal',
      label: 'Licence renewal clue',
      question: 'Is there a clue to when their OutSystems licence renews (date or season)?',
      why: ['personalization:layer3'],
      answer_type: 'text',
      optional: true,
      sources: [{ kind: 'firecrawl_search', query_template: '"{company}" OutSystems contract renewal' }],
      extraction_instruction: 'Only answer if a page states a renewal date, contract term or season. Otherwise Unknown.',
      stage: 2,
      ttl_days: 180,
      est_credits: { firecrawl: 0, apollo: 0 },
    },
    {
      key: 'revenue_public',
      label: 'Revenue (public source)',
      question: 'What is their annual revenue, from a public source?',
      why: ['gate:icp_fit'],
      answer_type: 'money_usd',
      sources: [
        { kind: 'crm_field', field: 'revenue_usd' },
        { kind: 'firecrawl_search', query_template: '"{company}" annual revenue' },
      ],
      extraction_instruction:
        'Return annual revenue in US dollars as a plain integer. Only use a public source (company site, filing, press, reputable business press). Apollo estimates do not count. Quote the sentence.',
      pass_rule: { min: 50_000_000, max: 500_000_000 },
      stage: 2,
      ttl_days: 365,
      est_credits: { firecrawl: 2, apollo: 0 },
    },
    {
      key: 'migration_intent',
      label: 'Migration intent',
      question: 'Is there migration intent: hiring for Java, .NET or cloud-native, a new CTO in the last 90 days, or cloud announcements?',
      why: ['gate:why_now', 'personalization:layer3'],
      answer_type: 'enum',
      enum_values: ['Strong', 'Some', 'None', 'Unknown'],
      sources: [
        { kind: 'firecrawl_scrape', target: 'careers_page' },
        { kind: 'firecrawl_search', query_template: '"{company}" new CTO OR "cloud migration" OR "modernization"', sources: ['news'] },
      ],
      extraction_instruction:
        'Strong if there is a dated hiring post for Java, .NET or cloud-native roles, a new CTO in the last 90 days, or a cloud migration announcement. Some if indirect. Quote the sentence and give its URL. Each finding with a date is also a signal.',
      stage: 2,
      ttl_days: 30,
      est_credits: { firecrawl: 2, apollo: 0 },
    },
  ],
};

/** Campaign: US mid-market. Overrides only what differs. */
export const OUTSYSTEMS_CAMPAIGN_RECIPE: { questions: QuestionOverride[]; overrides: RecipeOverrides } = {
  overrides: { regions: ['US'], industries: ['FinTech', 'PropTech', 'Logistics', 'Healthcare', 'SaaS', 'Credit unions', 'Retail'] },
  questions: [],
};

/** Sub-campaign: FinTech wave 3. Adds segment questions. */
export const OUTSYSTEMS_FINTECH_SUBCAMPAIGN_RECIPE: { questions: QuestionOverride[]; overrides: RecipeOverrides } = {
  overrides: { industries: ['FinTech'] },
  questions: [
    {
      key: 'payments_stack',
      label: 'Payments stack',
      question: 'What payments or core banking stack do they mention?',
      why: ['personalization:layer2'],
      answer_type: 'text',
      optional: true,
      sources: [{ kind: 'firecrawl_scrape', target: 'engineering_blog' }],
      extraction_instruction: 'Name payment processors or core banking platforms they say they use. Quote the sentence.',
      stage: 2,
      ttl_days: 180,
      est_credits: { firecrawl: 1, apollo: 0 },
    },
    {
      key: 'compliance_pressure',
      label: 'Compliance pressure',
      question: 'Is there visible compliance pressure (SOC 2, PCI DSS, state regulators, audits)?',
      why: ['personalization:layer2'],
      answer_type: 'enum',
      enum_values: ['Yes', 'No', 'Unknown'],
      optional: true,
      sources: [],
      extraction_instruction: 'Yes if the pages mention a compliance programme, certification or regulator action. Quote it.',
      stage: 2,
      ttl_days: 180,
      est_credits: { firecrawl: 0, apollo: 0 },
    },
  ],
};

export const AI_TESTING_OFFER_RECIPE: { questions: QuestionOverride[]; overrides: RecipeOverrides } = {
  overrides: {
    regions: ['US'],
    employees: { min: 50, max: 1000 },
    revenue_usd: { min: 20_000_000, max: 500_000_000 },
    personas: ['CTO', 'VP Engineering', 'Head of QA', 'Director Engineering'],
    exclusions: ['IT services', 'Competitor', 'Government', 'NGO'],
    signal_max_age_days: 60,
  },
  questions: [
    {
      key: 'release_cadence',
      label: 'Release cadence',
      question: 'How often do they ship (release cadence)?',
      why: ['personalization:layer2'],
      answer_type: 'text',
      sources: [{ kind: 'firecrawl_scrape', target: 'engineering_blog' }],
      extraction_instruction: 'State the release frequency if given (daily, weekly, monthly). Quote the sentence.',
      stage: 1,
      ttl_days: 90,
      est_credits: { firecrawl: 1, apollo: 0 },
    },
    {
      key: 'qa_hiring',
      label: 'QA hiring',
      question: 'What is their QA team size, and are they hiring SDET or QA roles?',
      why: ['gate:why_now', 'personalization:layer3'],
      answer_type: 'enum',
      enum_values: ['Hiring', 'Not hiring', 'Unknown'],
      sources: [{ kind: 'firecrawl_scrape', target: 'careers_page' }],
      extraction_instruction: 'Hiring if any open QA, SDET or test automation role is listed. Quote the job title and give the URL.',
      stage: 1,
      ttl_days: 30,
      est_credits: { firecrawl: 1, apollo: 0 },
    },
    {
      key: 'quality_pain',
      label: 'Quality pain',
      question: 'Is there public quality pain (app store or G2 reviews mentioning bugs, outages)?',
      why: ['personalization:layer3'],
      answer_type: 'enum',
      enum_values: ['Yes', 'No', 'Unknown'],
      sources: [{ kind: 'firecrawl_search', query_template: '"{company}" app reviews bugs crash outage' }],
      extraction_instruction: 'Yes if reviews or status pages mention bugs, crashes or outages. Quote one.',
      stage: 2,
      ttl_days: 60,
      est_credits: { firecrawl: 2, apollo: 0 },
    },
    {
      key: 'test_tooling',
      label: 'Test tooling',
      question: 'What test tooling do they use (Selenium, Robot Framework, Cypress, manual)?',
      why: ['personalization:layer2'],
      answer_type: 'text',
      sources: [{ kind: 'apollo_field', field: 'technologies' }],
      extraction_instruction: 'List test tools named on their pages or job posts. Quote the sentence.',
      stage: 2,
      ttl_days: 180,
      est_credits: { firecrawl: 0, apollo: 0 },
    },
    {
      key: 'regulated_industry',
      label: 'Regulated?',
      question: 'Are they in a regulated industry (FinTech, healthcare, credit unions)?',
      why: ['gate:icp_fit'],
      answer_type: 'boolean',
      sources: [{ kind: 'crm_field', field: 'industry' }],
      extraction_instruction: 'true or false.',
      stage: 0,
      ttl_days: 365,
      est_credits: { firecrawl: 0, apollo: 0 },
    },
  ],
};

export const AI_TESTING_CU_SUBCAMPAIGN_RECIPE: { questions: QuestionOverride[]; overrides: RecipeOverrides } = {
  overrides: { industries: ['Credit unions'] },
  questions: [
    {
      key: 'digital_banking_platform',
      label: 'Banking platform',
      question: 'Which digital banking platform do they use?',
      why: ['personalization:layer2'],
      answer_type: 'text',
      sources: [{ kind: 'firecrawl_scrape', target: 'homepage' }],
      extraction_instruction: 'Name the online or mobile banking platform vendor if stated. Quote it.',
      stage: 2,
      ttl_days: 180,
      est_credits: { firecrawl: 1, apollo: 0 },
    },
    {
      key: 'recent_app_releases',
      label: 'Recent releases',
      question: 'What recent app releases have they made and how are they rated?',
      why: ['personalization:layer3'],
      answer_type: 'text',
      optional: true,
      sources: [{ kind: 'firecrawl_search', query_template: '"{company}" mobile app release rating' }],
      extraction_instruction: 'Summarise recent releases and star ratings with a quote.',
      stage: 2,
      ttl_days: 60,
      est_credits: { firecrawl: 2, apollo: 0 },
    },
  ],
};
