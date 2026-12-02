import 'server-only';
import { MockResearchProvider } from './mock';
import type { ResearchProvider } from './types';

/**
 * MOCK: always the mock provider in this phase. The live version should read `research_answers` and `signals` and start the
 * existing stage runner (lib/research/runner.ts); screens keep this interface.
 */
export function getResearch(): ResearchProvider {
  return new MockResearchProvider();
}
