/** Simple matching for filters on data we already hold: the mock provider and the cached company table use the same rules. */

/** Every word must appear somewhere in the fields. */
export function matchesWords(q: string, fields: (string | null | undefined)[]) {
  const hay = fields.filter(Boolean).join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/** "min,max" as Apollo writes headcount ranges. An unknown number never matches. */
export function inRange(n: number | null, range: string) {
  if (n === null) return false;
  const [min, max] = range.split(',').map(Number);
  return n >= (min || 0) && n <= (max || Number.MAX_SAFE_INTEGER);
}

export function matchesLocation(q: string, o: { city: string | null; state: string | null; country: string | null }) {
  return matchesWords(q.replace(/,/g, ' '), [o.city, o.state, o.country]);
}
