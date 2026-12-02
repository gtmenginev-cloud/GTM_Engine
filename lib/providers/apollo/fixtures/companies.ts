import type { ApolloOrganization } from '../types';
import { mockId } from './ids';

/**
 * MOCK: 15 fictional companies in our ICP (US SaaS, FinTech, PropTech, Logistics, Healthcare; 20M to 500M USD revenue).
 * Every domain uses the reserved .example TLD (D24) and every phone number is in the fictional 555-01xx range.
 */
type Row = [name: string, slug: string, industry: string, city: string, state: string, employees: number, revenueM: number, founded: number, growth12: number, tech: string[], about: string];

const SAAS = 'computer software', FIN = 'financial services', PROP = 'real estate', LOG = 'logistics & supply chain', HEALTH = 'hospital & health care';

const ROWS: Row[] = [
  ['Quillstack Software', 'quillstack', SAAS, 'Austin', 'Texas', 420, 62, 2011, 8.4, ['OutSystems', 'Salesforce', 'Amazon Web Services'], 'Contract lifecycle software for mid-market legal teams.'],
  ['Tallowmere Systems', 'tallowmere', SAAS, 'Denver', 'Colorado', 260, 38, 2014, 2.1, ['Mendix', 'Microsoft Azure', 'HubSpot'], 'Low-code platform services and migration tooling.'],
  ['Bramblewick Cloud', 'bramblewick', SAAS, 'Raleigh', 'North Carolina', 780, 145, 2008, 11.9, ['Java', 'Kubernetes', 'Datadog'], 'Field-service scheduling software for utilities.'],
  ['Fernlight Payments', 'fernlight', FIN, 'Charlotte', 'North Carolina', 510, 118, 2010, 14.2, ['OutSystems', 'Oracle Database', 'Amazon Web Services'], 'Payment acceptance and settlement for regional banks.'],
  ['Cindervale Credit', 'cindervale', FIN, 'Salt Lake City', 'Utah', 190, 27, 2016, 5.5, ['Salesforce', 'Selenium', 'Microsoft Azure'], 'Consumer credit decisioning for credit unions.'],
  ['Harrowfen Lending', 'harrowfen', FIN, 'Atlanta', 'Georgia', 340, 74, 2012, -1.8, ['OutSystems', 'SQL Server', 'Twilio'], 'Small-business lending platform.'],
  ['Mossbridge PropTech', 'mossbridge', PROP, 'Chicago', 'Illinois', 150, 22, 2017, 19.0, ['React', 'Google Cloud', 'Segment'], 'Lease workflow software for multifamily owners.'],
  ['Lintel and Loam', 'lintelandloam', PROP, 'Phoenix', 'Arizona', 230, 41, 2013, 3.7, ['OutSystems', 'Yardi', 'Microsoft Azure'], 'Maintenance and inspection platform for property managers.'],
  ['Gableworth', 'gableworth', PROP, 'Tampa', 'Florida', 610, 132, 2006, 6.6, ['.NET', 'Salesforce', 'Amazon Web Services'], 'Title and closing software for brokerages.'],
  ['Drayhollow Freight', 'drayhollow', LOG, 'Memphis', 'Tennessee', 940, 310, 1998, 4.3, ['OutSystems', 'SAP', 'IBM AS/400'], 'Truckload brokerage with an in-house dispatch platform.'],
  ['Parcelwren', 'parcelwren', LOG, 'Columbus', 'Ohio', 480, 96, 2009, 9.8, ['Java', 'Oracle Database', 'Cypress'], 'Regional parcel carrier and returns network.'],
  ['Saltmarrow Logistics', 'saltmarrow', LOG, 'Savannah', 'Georgia', 720, 205, 2001, 0.4, ['SAP', 'Microsoft Dynamics', 'Power BI'], 'Port drayage and warehousing.'],
  ['Wrenfield Health', 'wrenfield', HEALTH, 'Nashville', 'Tennessee', 880, 260, 2004, 7.2, ['Epic', 'Selenium', 'Microsoft Azure'], 'Outpatient clinic network with its own patient app.'],
  ['Corvane Care', 'corvane', HEALTH, 'Minneapolis', 'Minnesota', 370, 68, 2011, 1.5, ['Salesforce Health Cloud', 'Amazon Web Services', 'Robot Framework'], 'Home-care coordination software and services.'],
  ['Thistledown Diagnostics', 'thistledown', HEALTH, 'Boston', 'Massachusetts', 980, 480, 1999, 5.9, ['OutSystems', 'Java', 'Snowflake'], 'Clinical laboratory network and results portal.'],
];

export const COMPANIES: ApolloOrganization[] = ROWS.map(([name, slug, industry, city, state, employees, revenueM, founded, growth12, tech, about], i) => ({
  id: mockId('org', i + 1),
  name,
  website_url: `https://www.${slug}.example`,
  linkedin_url: `https://linkedin.example/company/${slug}`,
  primary_domain: `${slug}.example`,
  phone: `+1 555-01${String(10 + i)}`,
  founded_year: founded,
  logo_url: null,
  owned_by_organization_id: null,
  industry,
  industries: [industry],
  secondary_industries: [],
  keywords: [],
  estimated_num_employees: employees,
  raw_address: `${city}, ${state}, United States`,
  city,
  state,
  postal_code: null,
  country: 'United States',
  short_description: about,
  annual_revenue_printed: `${revenueM}M`,
  annual_revenue: revenueM * 1_000_000,
  total_funding: null,
  total_funding_printed: null,
  latest_funding_round_date: null,
  latest_funding_stage: null,
  technology_names: tech,
  current_technologies: tech.map((t) => ({ uid: t.toLowerCase().replace(/[^a-z0-9]+/g, '_'), name: t, category: 'Other' })),
  departmental_head_count: { engineering: Math.round(employees * 0.16), information_technology: Math.round(employees * 0.05), operations: Math.round(employees * 0.22), sales: Math.round(employees * 0.12), finance: Math.round(employees * 0.04) },
  organization_headcount_six_month_growth: Math.round(growth12 * 5) / 10,
  organization_headcount_twelve_month_growth: growth12,
}));

/** 1-based company number as used in the other fixture tables. */
export const company = (n: number) => COMPANIES[n - 1];
