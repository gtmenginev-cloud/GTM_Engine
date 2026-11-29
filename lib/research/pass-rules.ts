import type { PassRule, ResearchQuestion } from './schema';

export type PassResult = { pass: boolean; reason: string };

/** Parses money like "$120M", "120 million", "1.2B", "120000000". Returns null when not a number. */
export function parseMoneyUsd(v: string | null | undefined): number | null {
  if (!v) return null;
  const s = v.replace(/[, ]/g, '').toLowerCase();
  const m = s.match(/\$?(\d+(?:\.\d+)?)(k|m|mm|mn|million|b|bn|billion)?/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  const mult = { k: 1e3, m: 1e6, mm: 1e6, mn: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 }[m[2] as 'k'] ?? 1;
  return Math.round(n * mult);
}

const fmtUsd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : `$${Math.round(n / 1e6)}M`);

/** Evaluates a question's pass_rule against an answer value. No rule = always passes. */
export function evaluatePassRule(q: Pick<ResearchQuestion, 'pass_rule' | 'answer_type' | 'question'>, value: string | null): PassResult {
  const rule: PassRule | undefined = q.pass_rule;
  if (!rule) return { pass: true, reason: 'No pass rule' };
  if ('in' in rule) {
    const ok = value !== null && rule.in.some((x) => x.toLowerCase() === value.toLowerCase());
    return { pass: ok, reason: ok ? `${value}` : `${value ?? 'No answer'} (needs ${rule.in.join(' or ')})` };
  }
  if ('not_in' in rule) {
    const ok = value === null || !rule.not_in.some((x) => x.toLowerCase() === value.toLowerCase());
    return { pass: ok, reason: ok ? `${value ?? 'No answer'}` : `${value} is excluded` };
  }
  const n = q.answer_type === 'money_usd' ? parseMoneyUsd(value) : value === null ? null : Number(value);
  if (n === null || Number.isNaN(n)) return { pass: false, reason: 'No numeric answer' };
  const fmt = q.answer_type === 'money_usd' ? fmtUsd : (x: number) => String(x);
  if (rule.min !== undefined && n < rule.min) return { pass: false, reason: `${fmt(n)} is below ${fmt(rule.min)}` };
  if (rule.max !== undefined && n > rule.max) return { pass: false, reason: `${fmt(n)} is above ${fmt(rule.max)}` };
  return { pass: true, reason: `${fmt(n)} in band` };
}
