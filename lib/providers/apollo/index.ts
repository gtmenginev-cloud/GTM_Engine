import 'server-only';
import { ApolloSetupError, createLiveApolloProvider } from './live';
import { MockApolloProvider } from './mock';
import type { ApolloProvider } from './provider';

export type ApolloMode = 'mock' | 'live';

/** APOLLO_MODE: "mock" (default) or "live". Anything else is an error, so a typo cannot silently pick one. */
export function apolloMode(env: Record<string, string | undefined> = process.env): ApolloMode {
  const v = (env.APOLLO_MODE ?? '').trim() || 'mock';
  if (v !== 'mock' && v !== 'live') throw new ApolloSetupError(`APOLLO_MODE must be "mock" or "live", not "${v}".`);
  return v;
}

export function getApollo(env: Record<string, string | undefined> = process.env): ApolloProvider {
  return apolloMode(env) === 'live' ? createLiveApolloProvider(env) : new MockApolloProvider();
}

export type { ApolloProvider } from './provider';
