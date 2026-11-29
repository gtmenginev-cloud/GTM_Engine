import {
  questionSchema,
  recipeOverridesSchema,
  type EffectiveRecipe,
  type QuestionOverride,
  type RecipeOverrides,
  type ResearchQuestion,
} from './schema';

export type Level = 'offer' | 'campaign' | 'subcampaign';
export type RecipeInput = { level: Level; questions: unknown; overrides: unknown } | null | undefined;

const DEFAULT_SIGNAL_AGE = 60;

/**
 * effective_recipe = merge(offer_template, campaign_overrides, subcampaign_overrides).
 * Later levels override by question.key (field by field); `enabled: false` at a lower level removes the question.
 * docs/RESEARCH_ENGINE.md "Recipes inherit down three levels".
 */
export function mergeRecipes(levels: RecipeInput[]): EffectiveRecipe {
  const byKey = new Map<string, Partial<ResearchQuestion> & { key: string }>();
  const order: string[] = [];
  const origin: EffectiveRecipe['origin'] = {};
  let overrides: RecipeOverrides = {};

  for (const lvl of levels) {
    if (!lvl) continue;
    const qs = Array.isArray(lvl.questions) ? (lvl.questions as QuestionOverride[]) : [];
    for (const q of qs) {
      if (!q || typeof q.key !== 'string') continue;
      const prev = byKey.get(q.key);
      if (!prev) order.push(q.key);
      byKey.set(q.key, { ...(prev ?? {}), ...stripUndefined(q) });
      origin[q.key] = lvl.level;
    }
    const o = recipeOverridesSchema.safeParse(lvl.overrides ?? {});
    if (o.success) overrides = { ...overrides, ...stripUndefined(o.data) };
  }

  const questions: ResearchQuestion[] = [];
  for (const key of order) {
    const merged = byKey.get(key)!;
    if (merged.enabled === false) continue;
    const parsed = questionSchema.safeParse(merged);
    if (!parsed.success) {
      throw new RecipeError(`Question "${key}" is invalid after merging: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    }
    questions.push(parsed.data);
  }
  return {
    questions,
    overrides: { ...overrides, signal_max_age_days: overrides.signal_max_age_days ?? DEFAULT_SIGNAL_AGE },
    origin,
  };
}

export class RecipeError extends Error {}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

export const questionsForStage = (r: EffectiveRecipe, stage: number) => r.questions.filter((q) => q.stage === stage);
