import type { RecipeOverrides } from './schema';

/** Pure free checks (stage 0). Also reused by Gate 1. docs/RESEARCH_ENGINE.md "Stages". */
export type AccountFacts = {
  name: string;
  domain: string;
  industry: string | null;
  employees: number | null;
  country: string | null;
  region: string | null;
  lifecycle: string;
  revenueUsd: number | null;
  revenueSourceKind: 'public' | 'apollo' | null;
};
export type LockFact = { lockType: string; heldBy: string | null; until: string | null; viaFamily: boolean };
export type Stage0Input = {
  account: AccountFacts;
  locks: LockFact[];
  domainSuppressed: { reason: string } | null;
  overrides: RecipeOverrides;
  now?: Date;
};
export type CheckResult = { pass: boolean; reasons: string[] };

const EXCLUDED_INDUSTRY_PATTERNS: Record<string, RegExp> = {
  'IT services': /it services|information technology (&|and) services|it consulting|outsourc|staffing|software development services/i,
  Competitor: /^$/, // competitors are flagged by lifecycle
  Government: /government|public sector|municipal/i,
  NGO: /ngo|non-?profit|charity|foundation/i,
};

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const isUS = (country: string | null, region: string | null) => /united states|^us$|usa/i.test(country ?? '') || /^US/.test(region ?? '');

export function activeLocks(locks: LockFact[], now = new Date()) {
  return locks.filter((l) => l.lockType !== 'none' && (!l.until || new Date(l.until) > now));
}

export function lockReason(l: LockFact): string {
  const fam = l.viaFamily ? ' (parent or subsidiary)' : '';
  switch (l.lockType) {
    case 'client': return `Active client${fam}`;
    case 'partner': return `Partner-owned${l.until ? ` until ${fmtDate(l.until)}` : ''}${fam}`;
    case 'referral': return `Referral in progress${fam}`;
    case 'inbound': return `Booked inbound${fam}`;
    default: return `Locked (${l.lockType})${fam}`;
  }
}

/** Stage 0: exclusions, locks, suppression, size, region, industry. No external calls. */
export function runStage0({ account: a, locks, domainSuppressed, overrides: o, now = new Date() }: Stage0Input): CheckResult {
  const reasons: string[] = [];
  for (const ex of o.exclusions ?? []) {
    const re = EXCLUDED_INDUSTRY_PATTERNS[ex] ?? new RegExp(ex, 'i');
    if (a.industry && re.test(a.industry)) reasons.push(`${ex} firm`);
  }
  if (a.lifecycle === 'Competitor') reasons.push('Competitor');
  if (a.lifecycle === 'Excluded' && !reasons.length) reasons.push('Marked Excluded in CRM');
  for (const l of activeLocks(locks, now)) reasons.push(lockReason(l));
  if (domainSuppressed) reasons.push(`Domain suppressed (${domainSuppressed.reason})`);

  const us = isUS(a.country, a.region);
  if (o.regions?.length) {
    const inRegion = o.regions.some((r) => (r === 'US' ? us : (a.region ?? '').toLowerCase().startsWith(r.toLowerCase()) || (a.country ?? '').toLowerCase() === r.toLowerCase()));
    if (!inRegion) reasons.push(`Region ${a.region ?? a.country ?? 'unknown'} is outside ${o.regions.join(', ')}`);
  }
  const band = !us && o.employees_outside_us ? o.employees_outside_us : o.employees;
  if (band) {
    if (a.employees === null) reasons.push('Employee count unknown');
    else if (a.employees < band.min) reasons.push(`Too small: ${a.employees} employees (min ${band.min})`);
    else if (a.employees > band.max) reasons.push(`Too large: ${a.employees} employees (max ${band.max})`);
  }
  if (o.industries?.length && a.industry && !o.industries.some((i) => i.toLowerCase() === a.industry!.toLowerCase())) {
    reasons.push(`Industry ${a.industry} not in ${o.industries.join(', ')}`);
  }
  return { pass: reasons.length === 0, reasons };
}
