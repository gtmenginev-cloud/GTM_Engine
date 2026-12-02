import type { ApolloOrganization, ApolloSequenceDetail } from '../apollo/types';

export type BlockKind = 'competitor' | 'current_client' | 'past_client' | 'do_not_contact';
export type BlockedAccount = { organization_id: string; kind: BlockKind; reason: string; since: string };

/**
 * What GTM Engine itself stores, so that opening a screen never spends Apollo credits. When live: company facts come from
 * `accounts` (filled once by enrichment), blocks from `account_locks`, lifecycle and `suppressions`, and steps from
 * `sequences` and `sequence_steps` (D13: Apollo is a data source, and it has no documented endpoint that reads steps).
 */
export interface WorkspaceSource {
  readonly mode: 'mock' | 'live';
  knownOrganizations(): Promise<ApolloOrganization[]>;
  blockedAccounts(): Promise<BlockedAccount[]>;
  sequenceDetail(sequenceId: string): Promise<ApolloSequenceDetail | null>;
}
