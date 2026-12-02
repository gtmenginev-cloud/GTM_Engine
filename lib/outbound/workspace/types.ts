import type { BlockKind } from '@/lib/providers/workspace/types';

/** Row types the Outbound screens render. Built only by loaders.ts, so a provider change never reaches a component. */
export type Block = { kind: BlockKind; reason: string };
export const BLOCK_LABEL: Record<BlockKind, string> = { competitor: 'Competitor', current_client: 'Current client', past_client: 'Past client', do_not_contact: 'Do not contact' };

export type CompanyRow = {
  id: string; name: string; domain: string | null; industry: string | null; employees: number | null; revenue: number | null; revenue_printed: string | null;
  location: string | null; founded: number | null; growth12: number | null; tech: string[]; about: string | null; website: string | null;
  contacts: number; last_activity: string | null; researched_at: string | null; block: Block | null;
};

/** No email address and no phone number: those reach the browser only through Reveal. */
export type PersonRow = {
  id: string; first_name: string; last_name_masked: string; title: string | null; seniority: string | null; department: string | null;
  company: Pick<CompanyRow, 'id' | 'name' | 'industry' | 'employees' | 'revenue' | 'revenue_printed' | 'location'> | null; company_name: string | null;
  has_email: boolean; has_phone: boolean; email_cost: number; phone_cost: number; saved: boolean; block: Block | null;
};

export type Activity = { at: string; kind: 'email' | 'reply' | 'call' | 'sequence' | 'deal' | 'task'; text: string };

/** What a list or a sequence stores about a person or company added in this browser. */
export type Snap = { id: string; name: string; sub: string | null; company: string | null };

export type ListRow = { id: string; name: string; modality: 'contacts' | 'accounts'; count: number; updated_at: string };
export type SequenceRow = { id: string; name: string; active: boolean; steps: number; contacted: number; active_contacts: number; delivered: number; replied: number; bounced: number; meetings: number; last_used_at: string | null };
export type EnrolledRow = Snap & { status: string; step: number | null; added_at: string | null; note: string | null };
export type TaskRow = { id: string; kind: 'call' | 'linkedin' | 'follow_up'; title: string; note: string | null; due_at: string; priority: 'high' | 'medium' | 'low'; status: 'scheduled' | 'completed' | 'skipped'; person: string | null; company: string | null; linkedin_url: string | null };

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
