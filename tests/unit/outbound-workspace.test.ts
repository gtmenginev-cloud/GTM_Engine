import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countDrafts, weeksBack, withDecisions, type DraftRecord } from '../../lib/outbound/workspace/analytics';
import { checkDraft, failed } from '../../lib/outbound/workspace/checks';
import { departmentFromTitle, seniorityFromTitle } from '../../lib/outbound/workspace/derive';
import { COMPANY_FILTERS, PEOPLE_FILTERS, countFilters, parseFilters, toPeopleSearch, toQuery } from '../../lib/outbound/workspace/filters';
import { loadAnalytics, loadCompanies, loadHome, loadListMembers, loadLists, loadPeople, loadSequence, loadSequences } from '../../lib/outbound/workspace/loaders';
import { INITIAL, parseState, reduce, splitBlocked, type Decision } from '../../lib/outbound/workspace/state';
import { stepDays, toApolloSteps, toUiSteps, validateSteps, type UiStep } from '../../lib/outbound/workspace/steps';
import { BLOCK_LABEL } from '../../lib/outbound/workspace/types';
import { COMPANIES } from '../../lib/providers/apollo/fixtures/companies';
import { PEOPLE } from '../../lib/providers/apollo/fixtures/people';
import { mockWorld } from '../../lib/providers/apollo/mock';
import { MockApprovalsSource } from '../../lib/providers/approvals/mock';

test('seniority and department come from the title and agree with the fixture truth', () => {
  for (const { person } of PEOPLE) assert.equal(seniorityFromTitle(person.title), person.seniority, person.title!);
  assert.equal(departmentFromTitle('Chief Technology Officer'), 'Engineering');
  assert.equal(departmentFromTitle('Chief Information Officer'), 'IT');
  assert.equal(departmentFromTitle('Head of QA'), 'Engineering');
  assert.equal(departmentFromTitle(null), null);
  for (const { person } of PEOPLE) assert.ok(departmentFromTitle(person.title), person.title!);
});

test('filters: unknown keys and values are dropped, and the URL round trip keeps the rest', () => {
  const f = parseFilters({ q: ' cto ', seniority: ['vp', 'boss'], has_email: 'yes', evil: 'x', industry: 'real estate' }, PEOPLE_FILTERS);
  assert.deepEqual(f, { q: ['cto'], seniority: ['vp'], industry: ['real estate'] });
  assert.equal(countFilters(f), 2);
  assert.deepEqual(parseFilters(Object.fromEntries([...new URLSearchParams(toQuery(f))]), PEOPLE_FILTERS), f);
});

test('people filters map to documented Apollo parameters', () => {
  const p = toPeopleSearch({ title: ['CTO, Head of QA'], has_email: ['1'], revenue: ['20000000,50000000', '100000001,250000000'], company: ['fern'] }, COMPANIES)!;
  assert.deepEqual(p.person_titles, ['CTO', 'Head of QA']);
  assert.deepEqual(p.contact_email_status, ['verified', 'unverified', 'likely to engage']);
  assert.deepEqual(p.revenue_range, { min: 20000000, max: 250000000 });
  assert.deepEqual(p.organization_ids, [COMPANIES[3].id]);
  assert.equal(toPeopleSearch({ company: ['nobody'] }, COMPANIES), null);
});

test('people and company loaders: every filter narrows, and no row carries an email or a phone number', async () => {
  const all = await loadPeople({});
  assert.equal(all.rows.length, 40);
  const raw = JSON.stringify(all.rows);
  assert.ok(!raw.includes('@') && !raw.includes('555-01'));
  const cases: [string, string][] = [['title', 'CTO'], ['seniority', 'vp'], ['department', 'IT'], ['company', 'Fernlight'], ['industry', 'real estate'], ['headcount', '1,200'], ['location', 'Georgia'], ['revenue', '20000000,50000000'], ['has_email', '1']];
  for (const [k, v] of cases) {
    const n = (await loadPeople({ [k]: [v] })).rows.length;
    // "CTO" matches only titles that spell it that way.
    assert.ok(n > 0 && n < 40, `${k}=${v}: ${n}`);
  }
  // Two revenue ranges with a gap do not let the gap through.
  const gap = await loadPeople({ revenue: ['20000000,50000000', '250000001,500000000'] });
  assert.ok(gap.rows.every((r) => r.company!.revenue! <= 50e6 || r.company!.revenue! > 250e6));
  for (const [k, v] of [['industry', 'real estate'], ['tech', 'OutSystems'], ['researched', '1'], ['available', '1'], ['location', 'Georgia']]) {
    assert.ok(COMPANY_FILTERS.some((f) => f.key === k));
    const n = (await loadCompanies({ [k]: [v] })).length;
    assert.ok(n > 0 && n < 15, `${k}=${v}: ${n}`);
  }
});

test('lists and sequences: counts match their members, per-step stats add up', async () => {
  for (const l of await loadLists()) {
    const m = await loadListMembers(l);
    assert.equal(m.people.length + m.companies.length, l.count, l.name);
  }
  for (const s of await loadSequences()) {
    const d = (await loadSequence(s.id))!;
    assert.equal(d.enrolled.length, s.contacted);
    assert.equal(Object.values(d.stats).reduce((n, x) => n + x.replied, 0), s.replied);
    assert.equal(Object.values(d.stats).reduce((n, x) => n + x.bounced, 0), s.bounced);
    assert.equal(d.enrolled.filter((e) => e.status === 'active').length, s.active_contacts);
  }
  assert.equal(await loadSequence('nope'), null);
});

test('blocked accounts are never enrolled, approved or waiting in the fixtures except the planted draft', async () => {
  const blocked = new Set((await loadCompanies({})).filter((c) => c.block).map((c) => c.id));
  assert.equal(blocked.size, 4);
  const active = mockWorld().contacts.filter((c) => c.contact_campaign_statuses.some((s) => s.status === 'active'));
  assert.ok(active.every((c) => !blocked.has(c.organization_id!)));
  const { signals } = await loadHome(false);
  assert.ok(signals.every((s) => !blocked.has(s.organization_id)));
});

const ui: UiStep[] = [
  { id: 'a', kind: 'email', subject: 'Hello', body: 'Text' },
  { id: 'w1', kind: 'wait', days: 2 },
  { id: 'w2', kind: 'wait', days: 1 },
  { id: 'b', kind: 'linkedin', action: 'connect', note: 'No pitch' },
  { id: 'c', kind: 'call', note: '' },
];

test('sequence steps: waits become wait_time on the next step and back; every email is manual', () => {
  const api = toApolloSteps(ui);
  assert.deepEqual(api.map((s) => [s.position, s.type, s.wait_time]), [[1, 'manual_email', 0], [2, 'linkedin_step_connect', 3], [3, 'call', 0]]);
  assert.deepEqual(stepDays(ui), [0, 2, 3, 3, 3]);
  for (const d of mockWorld().sequences) {
    const back = toApolloSteps(toUiSteps(d));
    assert.deepEqual(back.map((s) => [s.type, s.wait_time]), d.emailer_steps.map((s) => [s.type, s.wait_time]));
    assert.deepEqual(validateSteps(toUiSteps(d)), {});
  }
});

test('sequence steps: validation', () => {
  assert.deepEqual(validateSteps(ui), {});
  assert.match(validateSteps([])._, /at least one/);
  assert.match(validateSteps([{ id: 'a', kind: 'email', subject: '', body: 'x' }]).a, /subject/);
  assert.match(validateSteps([{ id: 'a', kind: 'email', subject: 'x', body: ' ' }]).a, /body/);
  assert.match(validateSteps([...ui, { id: 'z', kind: 'wait', days: 2 }]).z, /cannot end/);
  assert.match(validateSteps([{ id: 'z', kind: 'wait', days: 0 }, ...ui]).z, /1 to 60/);
  // The second email may reply in the thread without a subject.
  assert.deepEqual(validateSteps([ui[0], { id: 'b', kind: 'email', subject: '', body: 'More' }]), {});
});

test('draft checks: exactly the planted drafts fail, each for its own reason', async () => {
  const src = new MockApprovalsSource();
  const bad: Record<string, string[]> = {};
  for (const d of await src.listPending()) {
    const c = checkDraft((await src.factsFor(d.id))!, { subject: d.draft_subject, body: d.draft_body, recipient: d.recipient, step: d.sequence?.step ?? 1 }, false);
    if (failed(c).length) bad[d.id] = failed(c).map((x) => x.key);
  }
  assert.deepEqual(bad, { 'draft-3': ['stale_proof'], 'draft-4': ['proof_lock'], 'draft-6': ['account_lock'], 'draft-8': ['open_gaps'] });
});

test('draft checks: kill switch, wrong recipient, price promise and empty text are refused', async () => {
  const src = new MockApprovalsSource();
  const d = (await src.listPending()).find((x) => x.id === 'draft-7')!;
  const facts = (await src.factsFor(d.id))!;
  const run = (o: Partial<{ subject: string; body: string; recipient: string }>, kill = false) => failed(checkDraft(facts, { subject: d.draft_subject, body: d.draft_body, recipient: d.recipient, step: 1, ...o }, kill)).map((x) => x.key);
  assert.deepEqual(run({}), []);
  assert.deepEqual(run({}, true), ['kill_switch']);
  assert.deepEqual(run({ recipient: 'other@else.example' }), ['recipient_lock']);
  assert.ok(run({ body: `${d.draft_body}\nWe can offer a discount.` }).includes('no_commitments'));
  assert.ok(run({ body: '  ' }).includes('empty'));
  assert.ok(run({ body: `${d.draft_body} ${'word '.repeat(210)}` }).includes('anti_slop'));
});

test('state: duplicates merge, undo removes, reveal adds credits, reset clears, bad storage starts fresh', () => {
  const snap = { id: 'p1', name: 'A', sub: null, company: null };
  let s = reduce(INITIAL, { type: 'addToList', listId: 'l', rows: [snap, snap] });
  s = reduce(s, { type: 'addToList', listId: 'l', rows: [snap, { ...snap, id: 'p2' }] });
  assert.deepEqual(s.listAdds.l.map((x) => x.id), ['p1', 'p2']);
  s = reduce(s, { type: 'task', id: 't', status: 'completed', at: 'x' });
  assert.equal(s.tasks.t?.status, 'completed');
  assert.deepEqual(reduce(s, { type: 'task', id: 't', status: 'scheduled', at: 'x' }).tasks, {});
  s = reduce(s, { type: 'reveal', personId: 'p1', data: { last_name: 'B', email: 'a@b.example' }, credits: 1 });
  s = reduce(s, { type: 'reveal', personId: 'p1', data: { last_name: 'B', phone: '1' }, credits: 8 });
  assert.deepEqual([s.credits, s.revealed.p1], [9, { last_name: 'B', email: 'a@b.example', phone: '1' }]);
  assert.deepEqual(parseState(JSON.stringify(s)), s);
  for (const raw of [null, '{', 'null', '{"v":0}']) assert.deepEqual(parseState(raw), INITIAL);
  assert.deepEqual(reduce(s, { type: 'reset' }), INITIAL);
});

test('bulk actions leave blocked rows out and say why', () => {
  const r = splitBlocked([{ block: null }, { block: { kind: 'current_client', reason: '' } }, { block: { kind: 'current_client', reason: '' } }], BLOCK_LABEL);
  assert.equal(r.allowed.length, 1);
  assert.equal(r.note, ', 2 blocked (Current client)');
});

test('analytics: made is the sum of its parts, decisions here replace pending, weeks cover the range', async () => {
  const a = await loadAnalytics(90, null);
  const c = countDrafts(a.records);
  assert.equal(c.made, c.approved + c.edited + c.rejected + c.pending);
  const sent = a.byWeek.reduce((n, w) => n + w.sent, 0);
  assert.ok(sent <= c.approved + c.edited);
  assert.equal(sent, a.bySequence.reduce((n, w) => n + w.sent, 0));
  assert.ok(a.byWeek.every((w) => a.weeks.includes(w.key)), 'every report week has a column');
  const decision: Decision = { status: 'approved_not_sent', edited: true, subject: '', body: '', reason: null, at: new Date().toISOString() };
  const after = countDrafts(withDecisions(a.records, { 'draft-1': decision, 'draft-2': { ...decision, status: 'rejected' } }));
  assert.deepEqual([after.pending, after.edited, after.rejected, after.made], [c.pending - 2, c.edited + 1, c.rejected + 1, c.made]);
  const rec: DraftRecord = { id: 'x', sequence_id: null, outcome: 'approved', at: '' };
  assert.equal(withDecisions([rec], { x: { ...decision, status: 'rejected' } })[0].outcome, 'approved');
  assert.deepEqual(weeksBack(8, new Date('2026-12-02T12:00:00Z')), ['2026-11-23', '2026-11-30']);
});
