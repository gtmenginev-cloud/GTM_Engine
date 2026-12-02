import 'server-only';
import { MockApprovalsSource } from './mock';
import type { ApprovalsSource } from './types';

/** MOCK: always the mock source in this phase. The live one reads `approvals`, `artifacts` and the email tables of the approval plan. */
export function getApprovals(): ApprovalsSource {
  return new MockApprovalsSource();
}
