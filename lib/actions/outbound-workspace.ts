'use server';

import { can } from '@/lib/auth/roles';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';
import { getApollo } from '@/lib/providers/apollo';
import { getApprovals } from '@/lib/providers/approvals';
import { getResearch } from '@/lib/providers/research';
import type { CompanyResearch } from '@/lib/providers/research/types';
import { getWorkspace } from '@/lib/providers/workspace';
import { checkDraft, failed, type DraftCheck } from '@/lib/outbound/workspace/checks';
import { attempt, loadCompany, loadPeople, PHONE_CREDITS, type CompanyDetail } from '@/lib/outbound/workspace/loaders';
import type { Revealed } from '@/lib/outbound/workspace/state';
import { BLOCK_LABEL, type Activity, type PersonRow, type Result } from '@/lib/outbound/workspace/types';

/**
 * Server actions of the Outbound workspace. MOCK: in this phase none of them writes to the database, calls a paid API or sends
 * anything. They check the role and the rules on the server, so the browser is not the only guard when real providers arrive.
 */
const NOT_ALLOWED = { ok: false as const, error: 'Your role can look at this but not run it.' };

async function killSwitchOn() {
  const db = await createClient();
  const { data, error } = await db.from('system_state').select('kill_switch').maybeSingle();
  // If the switch cannot be read, treat it as on.
  return error ? true : Boolean(data?.kill_switch);
}

async function blockReason(organizationId: string | null | undefined) {
  const b = (await getWorkspace().blockedAccounts()).find((x) => x.organization_id === organizationId);
  return b ? `${BLOCK_LABEL[b.kind]}: ${b.reason}` : null;
}

export async function companyDetail(id: string): Promise<Result<CompanyDetail>> {
  await requireUser();
  const r = await attempt(() => loadCompany(id));
  if (!r.ok) return r;
  return r.data ? { ok: true, data: r.data } : { ok: false, error: 'Company not found.' };
}

export async function personDetail(id: string): Promise<Result<{ person: PersonRow; activity: Activity[] }>> {
  await requireUser();
  const r = await attempt(async () => {
    const [{ rows }, { contacts }] = await Promise.all([loadPeople({}), getApollo().searchContacts({ page: 1, per_page: 100 })]);
    const person = rows.find((x) => x.id === id);
    const contact = contacts.find((c) => c.person_id === id);
    if (!person) return null;
    const events = contact ? (await getApollo().getContactSequenceActivity({ contact_id: contact.id })).events : [];
    const text = { enrolled: 'Added to', paused: 'Paused in', replied: 'Replied in', completed: 'Finished', removed: 'Removed from' };
    return { person, activity: events.map((e): Activity => ({ at: e.occurred_at, kind: e.type === 'replied' ? 'reply' : 'sequence', text: `${text[e.type]} ${e.sequence_name}${e.reason ? ` (${e.reason})` : ''}` })) };
  });
  if (!r.ok) return r;
  return r.data ? { ok: true, data: r.data } : { ok: false, error: 'Person not found.' };
}

/** One person, one field, one explicit click. MOCK: no credits are spent; the count shown is what Apollo would charge. */
export async function revealContact(personId: string, field: 'email' | 'phone'): Promise<Result<{ revealed: Revealed; credits: number }>> {
  const user = await requireUser();
  if (!can.operate(user.roles)) return NOT_ALLOWED;
  const r = await attempt(async () => {
    const { rows } = await loadPeople({});
    const row = rows.find((x) => x.id === personId);
    if (!row) return { error: 'Person not found.' };
    const why = await blockReason(row.company?.id);
    if (why) return { error: why };
    const res = await getApollo().matchPerson({ id: personId, reveal_phone_number: field === 'phone' });
    if (!res.person) return { error: 'Apollo found no match.' };
    if (field === 'email') return { revealed: { last_name: res.person.last_name, email: res.person.email }, credits: res.person.email ? row.email_cost : 0 };
    const pending = res.phone_enrichment?.status === 'pending';
    const phone = res.person.contact?.phone_numbers[0]?.raw_number ?? null;
    return { revealed: { last_name: res.person.last_name, phone, phone_pending: pending }, credits: phone || pending ? PHONE_CREDITS : 0 };
  });
  if (!r.ok) return r;
  return 'error' in r.data ? { ok: false, error: r.data.error! } : { ok: true, data: r.data as { revealed: Revealed; credits: number } };
}

/** MOCK: returns fixture research after a short wait. Blocked accounts are refused, as in Gate 1. */
export async function runCompanyResearch(organizationId: string): Promise<Result<CompanyResearch>> {
  const user = await requireUser();
  if (!can.operate(user.roles)) return NOT_ALLOWED;
  if (await killSwitchOn()) return { ok: false, error: 'The kill switch is on, so research is stopped.' };
  const why = await blockReason(organizationId);
  if (why) return { ok: false, error: why };
  return attempt(() => getResearch().runResearch(organizationId));
}

async function check(draftId: string, subject: string, body: string): Promise<DraftCheck[] | null> {
  const src = getApprovals();
  const [draft, facts, on] = await Promise.all([src.listPending().then((l) => l.find((d) => d.id === draftId)), src.factsFor(draftId), killSwitchOn()]);
  return draft && facts ? checkDraft(facts, { subject, body, recipient: draft.recipient, step: draft.sequence?.step ?? 1 }, on) : null;
}

/** Runs the rules on edited text. */
export async function recheckDraft(draftId: string, subject: string, body: string): Promise<Result<DraftCheck[]>> {
  await requireUser();
  const checks = await check(draftId, String(subject).slice(0, 500), String(body).slice(0, 10_000));
  return checks ? { ok: true, data: checks } : { ok: false, error: 'Draft not found.' };
}

/**
 * Says whether this exact text may be approved now. It never sends and has no mail code: SEND_ENABLED is false in this phase
 * and the decision itself is stored in the browser (MOCK).
 */
export async function approveDraft(draftId: string, subject: string, body: string): Promise<Result<{ checks: DraftCheck[] }>> {
  const user = await requireUser();
  if (!can.operate(user.roles)) return NOT_ALLOWED;
  const checks = await check(draftId, String(subject).slice(0, 500), String(body).slice(0, 10_000));
  if (!checks) return { ok: false, error: 'Draft not found.' };
  const bad = failed(checks);
  return bad.length ? { ok: false, error: `Not approved. ${bad.map((c) => `${c.label}: ${c.detail}`).join('. ')}` } : { ok: true, data: { checks } };
}
