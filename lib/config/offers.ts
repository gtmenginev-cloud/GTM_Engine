/**
 * Offer names from docs/PRODUCT.md. Codes are DB-only; the UI shows names.
 * Names are proposals pending the marketing manager's confirmation (DECISIONS D17): the seed writes these
 * into the `offers` table, and the app reads names from the table, so renaming is one change.
 */
export const OFFERS = [
  { code: 'A1', name: 'Managed Engineering', family: 'AI for your product', buyer_trigger: 'Run all or part of our tech for us' },
  { code: 'A2', name: 'New Product Build', family: 'AI for your product', buyer_trigger: 'We need a new product, fast' },
  { code: 'A3', name: 'AI-First Testing', family: 'AI for your product', buyer_trigger: 'We ship faster than we can test' },
  { code: 'A4', name: 'OutSystems and Legacy Exit', family: 'AI for your product', buyer_trigger: 'Our legacy or low-code platform blocks us' },
  { code: 'A5', name: 'SNAP Platform', family: 'AI for your product', buyer_trigger: 'Give our own team the platform' },
  { code: 'B1', name: 'AI Readiness Assessment', family: 'AI in your business', buyer_trigger: 'Everyone says do AI; nobody says where' },
  { code: 'B2', name: 'One-KPI AI Program', family: 'AI in your business', buyer_trigger: 'Make sales, finance or ops measurably better' },
  { code: 'B3', name: 'AI Agents and Data', family: 'AI in your business', buyer_trigger: 'Automate a custom job on our systems' },
] as const;

export type OfferCode = (typeof OFFERS)[number]['code'];
