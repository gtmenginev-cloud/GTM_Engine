import { vendorMatchTerms } from '@/lib/guards/deterministic';

/**
 * The incumbent vendor is internal only (PHASE_N8N_BRIDGE.md 3.5). Every vendor term, and the variants the vendor
 * guard matches (domain, domain label, name without company suffix), is replaced before any text reaches a prompt.
 */
export const SCRUB_REPLACEMENT = 'an outside partner';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type Scrub = (text: string) => string;

/** The guard's terms plus every word-prefix of a name down to its core ("Acme Data Services Inc." → "Acme Data Services"). */
export function scrubTerms(vendorTerms: readonly string[]): string[] {
  const base = vendorMatchTerms(vendorTerms);
  const out = new Set(base);
  for (const t of vendorTerms) {
    const ws = t.trim().toLowerCase().replace(/[.,]+$/, '').split(/\s+/);
    if (ws.length < 2 || /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/.test(ws.join(' '))) continue;
    const core = Math.min(...base.filter((b) => ws.join(' ').startsWith(b)).map((b) => b.split(/\s+/).length), ws.length);
    for (let n = ws.length; n >= core; n--) out.add(ws.slice(0, n).join(' ').replace(/[.,]+$/, ''));
  }
  return [...out].filter((x) => x.length >= 3);
}

export function makeScrub(vendorTerms: readonly string[]): Scrub {
  // Longest first, so "Acme Services Inc" is replaced whole before "Acme Services".
  const patterns = scrubTerms(vendorTerms)
    .sort((a, b) => b.length - a.length)
    .map((t) => new RegExp(`(^|[^a-z0-9])(?:https?://)?(?:www\\.)?${esc(t).replace(/[\s-]+/g, '[\\s-]+')}(?=$|[^a-z0-9])`, 'gi'));
  return (text) => patterns.reduce((s, re) => s.replace(re, (_m, pre: string) => `${pre}${SCRUB_REPLACEMENT}`), text.replace(/[‘’]/g, "'"));
}

/** Applies `scrub` to every string inside a JSON-like value. */
export function scrubDeep<T>(value: T, scrub: Scrub): T {
  if (typeof value === 'string') return scrub(value) as T;
  if (Array.isArray(value)) return value.map((v) => scrubDeep(v, scrub)) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubDeep(v, scrub)])) as T;
  return value;
}
