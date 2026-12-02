import type { ApolloPerson, ApolloPersonSearchHit } from '../types';
import { company } from './companies';
import { mockId } from './ids';

/** MOCK: 40 fictional people. Names are invented; emails use the .example domains in companies.ts; phones are 555-01xx. */
type Row = [companyNo: number, first: string, last: string, title: string, seniority: string, fn: string, email: 'verified' | 'unverified' | null, phone: boolean, saved: boolean];

const ROWS: Row[] = [
  [1, 'Dalia', 'Winterbourne', 'Chief Technology Officer', 'c_suite', 'engineering', 'verified', true, true],
  [1, 'Osric', 'Penhallow', 'Director of Engineering', 'director', 'engineering', 'verified', false, true],
  [1, 'Maribel', 'Stonecroft', 'Chief Financial Officer', 'c_suite', 'finance', 'verified', false, false],
  [2, 'Teodor', 'Ashwhistle', 'VP Engineering', 'vp', 'engineering', 'verified', true, false],
  [2, 'Junia', 'Farrowmere', 'Head of Partnerships', 'head', 'business_development', null, false, false],
  [3, 'Callum', 'Brackenridge-Oyelaran', 'VP Platform Engineering', 'vp', 'engineering', 'verified', true, true],
  [3, 'Priscilla', 'Thornquist', 'Director of Quality Engineering', 'director', 'engineering', 'verified', false, true],
  [3, 'Emeka', 'Larkhollow', 'Chief Information Officer', 'c_suite', 'information_technology', 'unverified', false, false],
  [4, 'Rosalind', 'Quartermaine', 'Chief Technology Officer', 'c_suite', 'engineering', 'verified', true, true],
  [4, 'Ignacio', 'Vellacourt', 'Director of Digital Platforms', 'director', 'information_technology', 'verified', true, true],
  [4, 'Henrietta', 'Osei-Wrenwood', 'VP Product', 'vp', 'product_management', 'verified', false, false],
  [5, 'Bastian', 'Merriwether', 'Head of Engineering', 'head', 'engineering', 'verified', false, true],
  [5, 'Solveig', 'Tamblyn', 'Chief Operating Officer', 'c_suite', 'operations', null, true, false],
  [6, 'Anselm', 'Duskfield', 'Chief Information Officer', 'c_suite', 'information_technology', 'verified', true, true],
  [6, 'Noor', 'Halvorsgate', 'VP Engineering', 'vp', 'engineering', 'verified', false, true],
  [6, 'Petra', 'Lindqvist-Amari', 'IT Manager', 'manager', 'information_technology', 'unverified', false, false],
  [7, 'Linus', 'Copperthwaite', 'Co-Founder and CTO', 'founder', 'engineering', 'verified', true, true],
  [7, 'Amara', 'Fennimore', 'Head of Product', 'head', 'product_management', 'verified', false, false],
  [8, 'Gideon', 'Marlowe-Sato', 'VP Technology', 'vp', 'information_technology', 'verified', true, true],
  [8, 'Ottilie', 'Brightwater', 'Director of Operations', 'director', 'operations', 'verified', false, false],
  [9, 'Cormac', 'Ellingsworth', 'Chief Technology Officer', 'c_suite', 'engineering', 'verified', false, true],
  [9, 'Yasmin', 'Dovecote', 'Director of Software Development', 'director', 'engineering', 'verified', false, false],
  [10, 'Hollis', 'Vanterpool', 'Chief Information Officer', 'c_suite', 'information_technology', 'verified', true, true],
  [10, 'Beatrix', 'Nakamura-Flint', 'Director of Application Development', 'director', 'engineering', 'verified', true, true],
  [10, 'Rufus', 'Oakhampton', 'Enterprise Architect', 'senior', 'information_technology', 'verified', false, true],
  [10, 'Delphine', 'Garrowby', 'Chief Financial Officer', 'c_suite', 'finance', 'unverified', false, false],
  [11, 'Tobias', 'Wexcombe', 'VP Information Technology', 'vp', 'information_technology', 'verified', true, true],
  [11, 'Ingrid', 'Pellworth', 'Head of QA', 'head', 'engineering', 'verified', false, true],
  [11, 'Marcellus', 'Dray-Iverson', 'Director of Engineering', 'director', 'engineering', null, false, false],
  [12, 'Winifred', 'Saltonstrand', 'Head of IT', 'head', 'information_technology', 'verified', false, true],
  [12, 'Leopold', 'Harbinger-Reyes', 'VP Operations', 'vp', 'operations', 'verified', true, false],
  [13, 'Seraphina', 'Oduya-Marsh', 'VP Digital Health', 'vp', 'information_technology', 'verified', true, true],
  [13, 'Barnaby', 'Kettleridge', 'Director of Quality Assurance', 'director', 'engineering', 'verified', false, true],
  [13, 'Lucinda', 'Farnsworth-Cho', 'Chief Information Officer', 'c_suite', 'information_technology', 'verified', false, false],
  [14, 'Magnus', 'Thackerby', 'Chief Technology Officer', 'c_suite', 'engineering', 'verified', false, true],
  [14, 'Elowen', 'Prestwick', 'Product Manager', 'manager', 'product_management', 'unverified', false, false],
  [15, 'Cassius', 'Northmere', 'Chief Information Officer', 'c_suite', 'information_technology', 'verified', true, true],
  [15, 'Imogen', 'Baptiste-Vale', 'Director of Laboratory Systems', 'director', 'information_technology', 'verified', false, true],
  [15, 'Frederick', 'Amundsen-Lowe', 'VP Engineering', 'vp', 'engineering', 'verified', true, false],
  [15, 'Clementine', 'Harkaway', 'Head of Test Automation', 'head', 'engineering', 'verified', false, true],
];

export type MockPerson = { no: number; companyNo: number; saved: boolean; phone: string | null; hit: ApolloPersonSearchHit; person: ApolloPerson };

const obfuscate = (last: string) => `${last.slice(0, 2)}***${last.slice(-1)}`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, '');

export const PEOPLE: MockPerson[] = ROWS.map(([companyNo, first, last, title, seniority, fn, email, phone, saved], i) => {
  const org = company(companyNo);
  const id = mockId('person', i + 1);
  return {
    no: i + 1,
    companyNo,
    saved,
    phone: phone ? `+1 (555) 555-01${String(40 + i).padStart(2, '0')}` : null,
    hit: {
      id,
      first_name: first,
      last_name_obfuscated: obfuscate(last),
      title,
      last_refreshed_at: '2026-11-18T09:00:00.000+00:00',
      has_email: Boolean(email),
      has_city: true,
      has_state: true,
      has_country: true,
      has_direct_phone: phone ? 'Yes' : null,
      organization: { name: org.name, has_industry: true, has_phone: true, has_city: true, has_state: true, has_country: true, has_zip_code: false, has_revenue: true, has_employee_count: true },
    },
    person: {
      id,
      first_name: first,
      last_name: last,
      name: `${first} ${last}`,
      linkedin_url: `https://linkedin.example/in/${slug(first)}-${slug(last)}`,
      title,
      headline: `${title} at ${org.name}`,
      email: email ? `${slug(first)}.${slug(last)}@${org.primary_domain}` : null,
      email_status: email,
      organization_id: org.id,
      match_confidence: 'high',
      city: org.city,
      state: org.state,
      country: org.country,
      departments: seniority === 'c_suite' ? ['c_suite'] : [],
      subdepartments: [],
      functions: [fn],
      seniority,
    },
  };
});

export const personNo = (n: number) => PEOPLE[n - 1];
