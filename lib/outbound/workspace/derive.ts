import type { ApolloSeniority } from '@/lib/providers/apollo/types';

/** Apollo's people search returns a title but no seniority or department, so both are read from the title. Pure. */
export const SENIORITY_LABEL: Record<ApolloSeniority, string> = {
  owner: 'Owner', founder: 'Founder', c_suite: 'C-suite', partner: 'Partner', vp: 'VP', head: 'Head', director: 'Director', manager: 'Manager', senior: 'Senior', entry: 'Entry', intern: 'Intern',
};
export const DEPARTMENTS = ['Engineering', 'IT', 'Product', 'Operations', 'Finance', 'Business development'] as const;

const SENIORITY: [RegExp, ApolloSeniority][] = [
  [/\b(co-?)?founder\b/i, 'founder'], [/\bowner\b/i, 'owner'], [/\bchief\b|\bc[efiot]o\b/i, 'c_suite'], [/\bvp\b|vice president/i, 'vp'], [/\bhead\b/i, 'head'],
  [/\bdirector\b/i, 'director'], [/\bmanager\b/i, 'manager'], [/\b(senior|staff|principal|architect)\b/i, 'senior'], [/\bintern\b/i, 'intern'],
];
const DEPARTMENT: [RegExp, (typeof DEPARTMENTS)[number]][] = [
  [/\b(quality|qa|test)\b/i, 'Engineering'], [/financ|\bcfo\b/i, 'Finance'], [/\bproduct\b/i, 'Product'], [/operati|\bcoo\b/i, 'Operations'], [/partnership|business development|\bsales\b/i, 'Business development'],
  [/technology officer|\bcto\b|engineer|software|application|developer/i, 'Engineering'], [/information|\bit\b|\bcio\b|digital|systems|architect|technology/i, 'IT'],
];
export const seniorityFromTitle = (title: string | null) => SENIORITY.find(([re]) => re.test(title ?? ''))?.[1] ?? null;
export const departmentFromTitle = (title: string | null) => DEPARTMENT.find(([re]) => re.test(title ?? ''))?.[1] ?? null;
