import type { ApolloJobPosting, ApolloNewsArticle } from '../types';
import { company } from './companies';
import { daysAgo, mockId } from './ids';

/** MOCK: job postings and news for the fictional companies. URLs use .example and do not open. */
const JOBS: [companyNo: number, title: string, postedDaysAgo: number][] = [
  [1, 'Senior Java Engineer, OutSystems replacement', 9], [1, 'Cloud Platform Lead', 23],
  [3, 'Staff SDET, release automation', 6], [3, 'Platform Reliability Engineer', 40],
  [4, 'OutSystems to .NET Migration Lead', 4], [4, 'Director, Core Platform', 18],
  [5, 'QA Automation Engineer', 27],
  [6, 'OutSystems Developer', 12], [6, 'Solutions Architect, legacy modernization', 71],
  [8, 'OutSystems Tech Lead', 15],
  [10, 'Dispatch Platform Engineer (Java)', 3], [10, 'OutSystems Developer, contract', 33],
  [11, 'Manual QA Analyst', 8], [11, 'Cypress Test Engineer', 19],
  [13, 'Senior QA Engineer, patient app', 5], [13, 'Test Data Manager', 66],
  [15, 'Application Modernization Manager', 11], [15, 'OutSystems Architect', 25],
];
const NEWS: [companyNo: number, title: string, snippet: string, days: number, category: string][] = [
  [1, 'Quillstack names Dalia Winterbourne chief technology officer', 'The contract software company appointed a new CTO to lead its platform rebuild.', 38, 'hires'],
  [3, 'Bramblewick Cloud moves to weekly releases', 'The company said customers asked for smaller, faster updates.', 13, 'product'],
  [4, 'Fernlight Payments signs two regional banks', 'New settlement contracts start in the first quarter.', 7, 'contract'],
  [6, 'Harrowfen Lending reviews its low-code platform spend', 'The lender listed platform costs among items under review.', 20, 'cost_cutting'],
  [10, 'Drayhollow Freight opens a Dallas brokerage office', 'The expansion adds a new dispatch region.', 10, 'expansion'],
  [13, 'Wrenfield Health patient app outage delays check-ins', 'A release rollback restored service the same day.', 16, 'product'],
  [15, 'Thistledown Diagnostics plans a new results portal', 'The laboratory network will replace its current portal in phases.', 84, 'product'],
];

export const jobsFor = (organizationId: string, now = new Date()): ApolloJobPosting[] =>
  JOBS.flatMap(([n, title, days], i) => {
    const c = company(n);
    if (c.id !== organizationId) return [];
    return [{ id: mockId('job', i + 1), title, url: `https://careers.${c.primary_domain}/jobs/${i + 101}`, city: c.city, state: c.state, country: 'United States', last_seen_at: daysAgo(1, 8, now), posted_at: daysAgo(days, 9, now) }];
  });

export const newsFor = (organizationIds: string[], now = new Date()): ApolloNewsArticle[] =>
  NEWS.flatMap(([n, title, snippet, days, category], i) => {
    const c = company(n);
    if (!organizationIds.includes(c.id)) return [];
    const domain = i % 2 ? `news.${c.primary_domain}` : 'industrywire.example';
    return [{ id: mockId('news', i + 1), url: `https://${domain}/2026/${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, domain, title, snippet, organization_ids: [c.id], published_at: daysAgo(days, 10, now), event_categories: [category] }];
  });
