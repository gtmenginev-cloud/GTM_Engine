import { z } from 'zod';

/** Research question schema. docs/RESEARCH_ENGINE.md "Research question schema". */
export const sourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('apollo_field'), field: z.string() }),
  z.object({
    kind: z.literal('firecrawl_scrape'),
    target: z.enum(['homepage', 'careers_page', 'about_page', 'engineering_blog', 'press_page', 'case_studies']),
  }),
  z.object({ kind: z.literal('firecrawl_search'), query_template: z.string(), sources: z.array(z.enum(['web', 'news'])).optional() }),
  z.object({ kind: z.literal('crm_field'), field: z.string() }),
  z.object({ kind: z.literal('csv_import'), dataset: z.string() }),
]);
export type ResearchSource = z.infer<typeof sourceSchema>;

export const passRuleSchema = z.union([
  z.object({ in: z.array(z.string()).min(1) }),
  z.object({ min: z.number().optional(), max: z.number().optional() }),
  z.object({ not_in: z.array(z.string()).min(1) }),
]);
export type PassRule = z.infer<typeof passRuleSchema>;

export const questionSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]*$/, 'snake_case key'),
  question: z.string().min(3),
  /** Short column header for the research table (e.g. "Runs OutSystems?"). */
  label: z.string().optional(),
  why: z.array(z.string()).default([]),
  answer_type: z.enum(['enum', 'text', 'number', 'money_usd', 'date', 'boolean']),
  enum_values: z.array(z.string()).optional(),
  sources: z.array(sourceSchema).default([]),
  extraction_instruction: z.string().default(''),
  pass_rule: passRuleSchema.optional(),
  /** Required questions must be answered (or explicitly Unknown) for Gate 3. */
  optional: z.boolean().default(false),
  stage: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  ttl_days: z.number().int().positive().default(90),
  est_credits: z.object({ firecrawl: z.number().default(0), apollo: z.number().default(0) }).default({ firecrawl: 0, apollo: 0 }),
  enabled: z.boolean().default(true),
});
export type ResearchQuestion = z.infer<typeof questionSchema>;

/** Lower levels may override any field of a question by key; `enabled: false` removes it. */
export const questionOverrideSchema = questionSchema.partial().extend({ key: questionSchema.shape.key });
export type QuestionOverride = z.infer<typeof questionOverrideSchema>;

/** Campaign-level overrides (region, revenue band, size, personas, exclusions). */
export const recipeOverridesSchema = z.object({
  regions: z.array(z.string()).optional(),
  industries: z.array(z.string()).optional(),
  employees: z.object({ min: z.number(), max: z.number() }).optional(),
  employees_outside_us: z.object({ min: z.number(), max: z.number() }).optional(),
  revenue_usd: z.object({ min: z.number(), max: z.number() }).optional(),
  personas: z.array(z.string()).optional(),
  exclusions: z.array(z.string()).optional(),
  signal_max_age_days: z.number().int().positive().optional(),
});
export type RecipeOverrides = z.infer<typeof recipeOverridesSchema>;

export const recipeLevelSchema = z.object({
  level: z.enum(['offer', 'campaign', 'subcampaign']),
  questions: z.array(questionOverrideSchema),
  overrides: recipeOverridesSchema.default({}),
});
export type RecipeLevel = z.infer<typeof recipeLevelSchema>;

export type EffectiveRecipe = {
  questions: ResearchQuestion[];
  overrides: Required<Pick<RecipeOverrides, 'signal_max_age_days'>> & RecipeOverrides;
  /** Which level last set each question, for the recipe editor. */
  origin: Record<string, 'offer' | 'campaign' | 'subcampaign'>;
};

/** A stored answer. Every answer carries its source (grounding rule, DATA_MODEL.md). */
export const extractedAnswerSchema = z.object({
  key: z.string(),
  value: z.string().nullable(),
  quote: z.string().nullable(),
  source_url: z.string().nullable(),
  confidence: z.number().int().min(0).max(100),
});
export type ExtractedAnswer = z.infer<typeof extractedAnswerSchema>;
