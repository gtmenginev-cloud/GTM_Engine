import 'server-only';
import type { ApolloProvider } from './provider';

/** A setup problem the screens explain in place. Next.js hides the text of other server errors in production. */
export class ApolloSetupError extends Error {}

export class ApolloNotConnectedError extends ApolloSetupError {
  constructor(hasKey: boolean) {
    super(
      hasKey
        ? 'Apollo is not connected: APOLLO_API_KEY is set, but the live Outbound provider is not built yet (this phase is frontend only). Set APOLLO_MODE=mock.'
        : 'Apollo is not connected: APOLLO_API_KEY is missing. Add the key when the live provider is built, or set APOLLO_MODE=mock.',
    );
    this.name = 'ApolloNotConnectedError';
  }
}

/**
 * Stub for APOLLO_MODE=live. Every method rejects with ApolloNotConnectedError and no network request is made, with or without a
 * key. To build it: one fetch per method in provider.ts, `x-api-key` header, `checkBudget` before and `recordSpend` after each
 * call that costs credits (see lib/providers/people/apollo.ts, which already does this for four endpoints).
 */
export function createLiveApolloProvider(env: Record<string, string | undefined> = process.env): ApolloProvider {
  const fail = () => Promise.reject(new ApolloNotConnectedError(Boolean(env.APOLLO_API_KEY)));
  return {
    mode: 'live', searchPeople: fail, matchPerson: fail, searchOrganizations: fail, enrichOrganization: fail, getJobPostings: fail, searchNews: fail, searchAccounts: fail, searchContacts: fail,
    searchOpportunities: fail, getLabels: fail, searchSequences: fail, getContactSequenceActivity: fail, searchEmailerMessages: fail, searchTasks: fail, searchCalls: fail, syncReport: fail,
  };
}
