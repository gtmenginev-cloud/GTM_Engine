import { z } from 'zod';

/**
 * What the models must return (PHASE_CLAUDE_RESEARCH.md section 4). Validated with zod after every call; a call whose
 * output fails is retried once. Lengths are clipped later to what the sync contract accepts, not refused here.
 */
const text = z.string().trim();

/** Research: the account picture plus up to N contacts chosen from the leaders list. Role types come from config. */
export function researchOutput(roleTypes: readonly string[]) {
  return z.object({
    platformName: text.min(1),
    platformDescription: text,
    platformUsers: text,
    inHouseEngineering: text,
    companyNews: text,
    sources: z.array(text).max(40),
    contacts: z.array(z.object({
      apolloId: text.min(1),
      roleType: z.preprocess((v) => (typeof v === 'string' ? v.trim().toUpperCase() : v), z.enum(roleTypes as [string, ...string[]])),
      roleAngle: text.min(1),
      hook: text.min(1),
      hookSource: text,
      hookIsPersonal: z.boolean(),
    })).max(10),
  });
}
export type ResearchOutput = z.infer<ReturnType<typeof researchOutput>>;

const email = z.object({ subject: text.min(1), body: text.min(1) });
/** Writer and critic both return the whole sequence. */
export const draftOutput = z.object({
  email1: email,
  email2: email,
  email3: email,
  linkedin1: text.min(1),
  linkedin2: text.min(1),
  draftBasis: text,
});
export type DraftOutput = z.infer<typeof draftOutput>;
