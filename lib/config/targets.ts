/** Quarter targets shown on the Manager Home (set by the marketing manager; edit here until there is a settings screen). */
export const QUARTER_TARGETS = { sqls: 5, opportunities: 2, pipelineUsd: 500_000, interestedReplies: 20 };

export function currentQuarter(now = new Date()) {
  const q = Math.floor(now.getUTCMonth() / 3);
  const start = new Date(Date.UTC(now.getUTCFullYear(), q * 3, 1));
  const end = new Date(Date.UTC(now.getUTCFullYear(), q * 3 + 3, 1));
  const prevStart = new Date(Date.UTC(now.getUTCFullYear(), q * 3 - 3, 1));
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return {
    start, end, prevStart,
    label: `Q${q + 1} ${now.getUTCFullYear()} (${months[q * 3]} to ${months[q * 3 + 2]})`,
    daysLeft: Math.ceil((end.getTime() - now.getTime()) / 864e5),
    elapsed: (now.getTime() - start.getTime()) / (end.getTime() - start.getTime()),
  };
}
