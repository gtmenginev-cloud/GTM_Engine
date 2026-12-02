import 'server-only';
import { COMPANIES, company } from '../apollo/fixtures/companies';
import { daysAgo } from '../apollo/fixtures/ids';
import { mockWorld } from '../apollo/mock';
import type { BlockedAccount, WorkspaceSource } from './types';

/** MOCK: four blocked accounts, one per reason, so every block state can be seen. */
const blocks = (): BlockedAccount[] => [
  { organization_id: company(2).id, kind: 'competitor', reason: 'Sells low-code migration services in our market', since: daysAgo(120) },
  { organization_id: company(9).id, kind: 'current_client', reason: 'Active client: the account manager owns all contact', since: daysAgo(210) },
  { organization_id: company(12).id, kind: 'do_not_contact', reason: 'Asked to be removed by reply; the whole domain is suppressed', since: daysAgo(40) },
  { organization_id: company(14).id, kind: 'past_client', reason: 'Billing stopped in August; contact goes through the account manager', since: daysAgo(95) },
];

class MockWorkspaceSource implements WorkspaceSource {
  readonly mode = 'mock' as const;
  async knownOrganizations() {
    return COMPANIES;
  }
  async blockedAccounts() {
    return blocks();
  }
  async sequenceDetail(id: string) {
    return mockWorld().sequences.find((s) => s.emailer_campaign.id === id) ?? null;
  }
}

/** MOCK: always the mock source in this phase. */
export function getWorkspace(): WorkspaceSource {
  return new MockWorkspaceSource();
}
