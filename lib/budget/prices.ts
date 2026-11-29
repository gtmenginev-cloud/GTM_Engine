/**
 * Unit prices used for estimates and the spend ledger. Read from current provider docs on 29 Nov 2026
 * (Gemini pricing page; Apollo and Firecrawl API references). Change here, not in code (ARCHITECTURE.md
 * "Model IDs and prices change"). Gemini free tier is $0, but est_usd records the paid-tier price
 * so the budget reflects what production would cost.
 */
export const GEMINI_PRICES_PER_M: Record<string, { input: number; output: number }> = {
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.8-flash': { input: 0.75, output: 3.75 }, // rises to 1.50 / 7.50 on 1 Jan 2027
};
export const DEFAULT_GEMINI_PRICE = { input: 0.75, output: 3.75 };

export const FIRECRAWL = {
  scrapePerPage: 1,
  map: 1,
  searchPer10Results: 2,
  usdPerCredit: 19 / 3000, // Hobby plan, for estimates only
};

export const APOLLO = {
  peopleSearch: 0, // People API Search: 0 credits, no emails
  orgSearchPerPage: 1,
  orgEnrich: 1,
  personEnrichEmail: 1, // 1 credit when an email or demographics are found; phones (+8) never requested
  usdPerCredit: 0,
};

export function geminiUsd(model: string, inputTokens: number, outputTokens: number) {
  const p = GEMINI_PRICES_PER_M[model] ?? DEFAULT_GEMINI_PRICE;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
