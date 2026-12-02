import type {
  ApolloAccount, ApolloContact, ApolloEmailerCampaign, ApolloEmailerMessage, ApolloEmailerStep, ApolloEmailerTemplate, ApolloEmailerTouch, ApolloLabel, ApolloOpportunity,
  ApolloPhoneCall, ApolloReplyClass, ApolloSequenceDetail, ApolloStepType, ApolloTask, ApolloTaskType,
} from '../types';
import { COMPANIES, company } from './companies';
import { daysAgo, mockId } from './ids';
import { PEOPLE, personNo } from './people';

/**
 * MOCK: everything that happened. One table of enrollments drives contacts, emails, step counts, sequence stats and analytics, so
 * the same question has the same answer on every screen. Sends and replies here never happened: sending is disabled.
 */
export const SENDER = { email: 'outbound@indexnine.example', name: 'Outbound sender (mock)' };

// ---------------------------------------------------------------------------------------------------------------- Sequences
type StepRow = { type: ApolloStepType; wait: number; note?: string; subject?: string; body?: string };
type SeqRow = { name: string; active: boolean; createdDaysAgo: number; steps: StepRow[] };

const SEQUENCES: SeqRow[] = [
  {
    name: 'OutSystems Exit: FinTech and SaaS', active: true, createdDaysAgo: 60,
    steps: [
      { type: 'manual_email', wait: 0, subject: '{{signal}} and your OutSystems estate', body: 'Hi {{first_name}},\n\n{{signal_line}}\n\nWe moved a 400+ app OutSystems estate to production-ready code in 6 weeks for a global workforce company.\n\nWould a 2-week Sprint Zero on one app be useful?' },
      { type: 'linkedin_step_connect', wait: 2, note: 'Connect without a pitch. Mention the hiring signal only if they bring it up.' },
      { type: 'manual_email', wait: 3, subject: '', body: 'Hi {{first_name}},\n\nOne detail I left out: teams usually start with the app whose licence renews next.\n\nIs that decision on your list this quarter?' },
      { type: 'call', wait: 3, note: 'Ask which app hurts most. Do not quote prices.' },
      { type: 'manual_email', wait: 5, subject: '', body: 'Hi {{first_name}},\n\nI will close the loop here. If the platform question comes back, reply and I will send the Sprint Zero outline.' },
    ],
  },
  {
    name: 'Legacy Exit: Logistics IT leaders', active: true, createdDaysAgo: 50,
    steps: [
      { type: 'manual_email', wait: 0, subject: 'Dispatch platform hiring at {{company}}', body: 'Hi {{first_name}},\n\n{{signal_line}}\n\nWe help logistics teams move dispatch and billing off legacy platforms one workflow at a time.\n\nWorth 20 minutes?' },
      { type: 'manual_email', wait: 4, subject: '', body: 'Hi {{first_name}},\n\nHappy to share how we keep the old and new systems in step during the move. Should I send the outline?' },
      { type: 'call', wait: 3, note: 'Ask who owns the dispatch platform today.' },
    ],
  },
  {
    name: 'AI-First Testing: Healthcare and QA', active: true, createdDaysAgo: 58,
    steps: [
      { type: 'manual_email', wait: 0, subject: 'Release testing at {{company}}', body: 'Hi {{first_name}},\n\n{{signal_line}}\n\nWe build regression suites that keep pace with weekly releases.\n\nWould a look at one release cycle help?' },
      { type: 'linkedin_step_view_profile', wait: 1, note: 'View the profile and note any talks on testing.' },
      { type: 'manual_email', wait: 4, subject: '', body: 'Hi {{first_name}},\n\nMost teams start with the flow that breaks most often. Which one is it for you?' },
      { type: 'manual_email', wait: 6, subject: '', body: 'Hi {{first_name}},\n\nLast note from me. Reply any time and I will pick it up.' },
    ],
  },
  {
    name: 'Legacy Exit: PropTech pilot', active: false, createdDaysAgo: 4,
    steps: [
      { type: 'manual_email', wait: 0, subject: 'Inspection workflow at {{company}}', body: 'Hi {{first_name}},\n\n{{signal_line}}\n\nWould a 2-week Sprint Zero on one workflow be useful?' },
      { type: 'call', wait: 4, note: 'Pilot call script to be written.' },
    ],
  },
];

const seqId = (n: number) => mockId('sequence', n);
const stepId = (seq: number, pos: number) => mockId('step', seq * 16 + pos);
/** Days from enrollment to a step. */
const offset = (seq: number, pos: number) => SEQUENCES[seq - 1].steps.slice(0, pos).reduce((d, s) => d + s.wait, 0);

// -------------------------------------------------------------------------------------------------------------- Enrollments
type Enrollment = { p: number; seq: number; start: number; done: number; status: 'active' | 'finished' | 'paused' | 'bounced'; reply?: [ApolloReplyClass, daysAgo: number]; meeting?: true };
const ENROLLMENTS: Enrollment[] = [
  { p: 1, seq: 1, start: 34, done: 3, status: 'finished', reply: ['willing_to_meet', 28], meeting: true },
  { p: 2, seq: 1, start: 20, done: 5, status: 'finished' },
  { p: 9, seq: 1, start: 12, done: 3, status: 'finished', reply: ['follow_up_question', 0.1] },
  { p: 10, seq: 1, start: 4, done: 2, status: 'active' },
  { p: 12, seq: 1, start: 3, done: 1, status: 'bounced' },
  { p: 14, seq: 1, start: 48, done: 5, status: 'finished', reply: ['not_interested', 33] },
  { p: 15, seq: 1, start: 9, done: 3, status: 'active' },
  { p: 23, seq: 2, start: 27, done: 2, status: 'finished', reply: ['willing_to_meet', 21], meeting: true },
  { p: 24, seq: 2, start: 6, done: 2, status: 'active' },
  { p: 25, seq: 2, start: 41, done: 3, status: 'finished' },
  { p: 27, seq: 2, start: 10, done: 2, status: 'paused', reply: ['out_of_office', 6] },
  { p: 30, seq: 2, start: 45, done: 2, status: 'finished', reply: ['unsubscribe', 40] },
  { p: 7, seq: 3, start: 18, done: 4, status: 'finished' },
  { p: 28, seq: 3, start: 52, done: 4, status: 'finished', reply: ['person_referral', 1] },
  { p: 32, seq: 3, start: 2, done: 1, status: 'active' },
  { p: 33, seq: 3, start: 15, done: 4, status: 'finished', reply: ['follow_up_question', 0.3] },
  { p: 40, seq: 3, start: 5, done: 2, status: 'active' },
];

// -------------------------------------------------------------------------------------------------------------------- Lists
type ListRow = { name: string; modality: 'contacts' | 'accounts'; members: number[]; createdDaysAgo: number };
const LISTS: ListRow[] = [
  { name: 'OutSystems Exit: CTOs and CIOs', modality: 'contacts', members: [1, 9, 14, 23, 37], createdDaysAgo: 49 },
  { name: 'Logistics IT', modality: 'contacts', members: [23, 24, 25, 27, 30], createdDaysAgo: 46 },
  { name: 'Healthcare and QA leaders', modality: 'contacts', members: [7, 28, 32, 33, 40], createdDaysAgo: 55 },
  { name: 'OutSystems confirmed', modality: 'accounts', members: [1, 4, 6, 8, 10, 15], createdDaysAgo: 49 },
  { name: 'Wave 4 shortlist', modality: 'accounts', members: [3, 11, 13, 15], createdDaysAgo: 8 },
  { name: 'January event follow-up', modality: 'contacts', members: [], createdDaysAgo: 1 },
];
const labelId = (i: number) => mockId('label', i + 1);
const labelsFor = (modality: ListRow['modality'], n: number) => LISTS.flatMap((l, i) => (l.modality === modality && l.members.includes(n) ? [labelId(i)] : []));

// --------------------------------------------------------------------------------------------------------------- Deals, tasks
const DEALS: [companyNo: number, name: string, amount: number, stage: string, probability: number, closeIn: number, nextStep: string][] = [
  [1, 'Quillstack: OutSystems exit assessment', 180_000, 'Discovery', 30, 55, 'Send the Sprint Zero outline'],
  [10, 'Drayhollow: dispatch platform migration', 420_000, 'Scoping', 45, 80, 'Scoping call with the CIO'],
  [13, 'Wrenfield: regression testing pilot', 95_000, 'Qualified meeting', 20, 70, 'Confirm the release calendar'],
];

const TASKS: [p: number, type: ApolloTaskType, dueIn: number, priority: 'high' | 'medium' | 'low', title: string, note: string, status?: 'completed' | 'skipped'][] = [
  [15, 'call', -1, 'high', 'Call Noor Halvorsgate', 'Step 4. Ask which app hurts most. Do not quote prices.'],
  [32, 'linkedin_step_view_profile', -1, 'medium', 'View Seraphina Oduya-Marsh on LinkedIn', 'Step 2. Note any talks on testing.'],
  [1, 'action_item', 0, 'high', 'Send the Sprint Zero outline to Dalia Winterbourne', 'Promised on the call. Use the approved outline only.'],
  [33, 'linkedin_step_message', 0, 'medium', 'Message Barnaby Kettleridge on LinkedIn', 'Say that the answer to the suite question is on its way by email.'],
  [24, 'call', 1, 'medium', 'Call Beatrix Nakamura-Flint', 'Step 3. Ask who owns the dispatch platform today.'],
  [17, 'linkedin_step_connect', 2, 'low', 'Connect with Linus Copperthwaite', 'PropTech pilot. Connect without a pitch.'],
  [23, 'call', 3, 'high', 'Scoping call with Hollis Vanterpool', 'Agenda: dispatch workflows, data migration, team.'],
  [27, 'action_item', 6, 'low', 'Resume Tobias Wexcombe after leave', 'Out of office reply said back next week.'],
  [2, 'call', -12, 'medium', 'Call Osric Penhallow', 'Step 4.', 'completed'],
  [10, 'linkedin_step_connect', -2, 'medium', 'Connect with Ignacio Vellacourt', 'Step 2.', 'completed'],
  [25, 'call', -34, 'low', 'Call Rufus Oakhampton', 'Step 3.', 'skipped'],
];

const CALLS: [p: number, days: number, status: string, minutes: number, note: string][] = [
  [1, 22, 'completed', 24, 'Walked through two OutSystems apps. Licence renews in spring. Wants the Sprint Zero outline.'],
  [23, 15, 'completed', 31, 'Dispatch platform is the priority. CFO joins the next call.'],
  [2, 12, 'no-answer', 0, 'No answer, no voicemail left.'],
  [25, 34, 'no-answer', 0, 'No answer.'],
];

// ------------------------------------------------------------------------------------------------------------------- Builder
export type MockWorld = {
  contacts: ApolloContact[]; accounts: ApolloAccount[]; labels: ApolloLabel[]; campaigns: ApolloEmailerCampaign[]; sequences: ApolloSequenceDetail[];
  messages: ApolloEmailerMessage[]; tasks: ApolloTask[]; calls: ApolloPhoneCall[]; deals: ApolloOpportunity[];
};

export function buildWorld(now = new Date()): MockWorld {
  const ago = (d: number, h?: number) => daysAgo(d, h, now);

  const messages: ApolloEmailerMessage[] = [];
  for (const e of ENROLLMENTS) {
    const s = SEQUENCES[e.seq - 1];
    const who = personNo(e.p).person;
    const sent = s.steps.map((st, i) => ({ st, pos: i + 1 })).filter((x) => x.st.type === 'manual_email' && x.pos <= e.done);
    sent.forEach(({ st, pos }, i) => {
      const last = i === sent.length - 1;
      messages.push({
        id: mockId('message', messages.length + 1), user_id: null, status: 'completed', to_name: who.name, to_email: who.email, from_email: SENDER.email, from_name: SENDER.name,
        subject: (st.subject || `Re: ${s.steps[0].subject ?? ''}`).replace('{{company}}', company(personNo(e.p).companyNo).name).replace('{{signal}}', 'Your platform hiring'),
        body_text: st.body ?? null, due_at: ago(e.start - offset(e.seq, pos)), completed_at: ago(e.start - offset(e.seq, pos)), created_at: ago(e.start - offset(e.seq, pos) + 1),
        emailer_campaign_id: seqId(e.seq), emailer_step_id: stepId(e.seq, pos), campaign_name: s.name, campaign_position: pos,
        contact_id: mockId('contact', e.p), account_id: mockId('account', personNo(e.p).companyNo),
        bounce: e.status === 'bounced' && last, spam_blocked: false, replied: last && e.reply ? true : null, reply_class: last && e.reply ? e.reply[0] : null, demoed: last && e.meeting ? true : null, not_sent_reason: null,
      });
    });
  }

  const contacts: ApolloContact[] = PEOPLE.filter((x) => x.saved).map(({ no, companyNo, person }) => {
    const e = ENROLLMENTS.find((x) => x.p === no);
    const mine = messages.filter((m) => m.contact_id === mockId('contact', no)).map((m) => m.completed_at!).sort();
    return {
      id: mockId('contact', no), first_name: person.first_name, last_name: person.last_name, name: person.name, linkedin_url: person.linkedin_url, title: person.title, contact_stage_id: null,
      owner_id: null, person_id: person.id, organization_id: person.organization_id, organization_name: company(companyNo).name, account_id: mockId('account', companyNo),
      present_raw_address: `${person.city}, ${person.state}, ${person.country}`, source: 'api', created_at: ago(62), updated_at: ago(3), last_activity_date: mine.at(-1) ?? null,
      emailer_campaign_ids: e ? [seqId(e.seq)] : [], label_ids: labelsFor('contacts', no), email: person.email, email_status: person.email_status, email_unsubscribed: e?.reply?.[0] === 'unsubscribe' || null,
      sanitized_phone: null, phone_numbers: [],
      contact_campaign_statuses: e ? [{
        id: mockId('status', no), emailer_campaign_id: seqId(e.seq), inactive_reason: e.status === 'active' ? null : e.reply ? 'Replied' : e.status === 'bounced' ? 'Email bounced' : 'Finished all steps', status: e.status,
        added_at: ago(e.start), finished_at: e.status === 'finished' ? (e.reply ? ago(e.reply[1]) : mine.at(-1) ?? null) : null, paused_at: e.status === 'paused' && e.reply ? ago(e.reply[1]) : null, failure_reason: null,
        current_step_id: stepId(e.seq, Math.min(e.done + 1, SEQUENCES[e.seq - 1].steps.length)), current_step_position: Math.min(e.done + 1, SEQUENCES[e.seq - 1].steps.length),
      }] : [],
    };
  });

  const accounts: ApolloAccount[] = COMPANIES.map((c, i) => {
    const people = contacts.filter((x) => x.organization_id === c.id);
    return { id: mockId('account', i + 1), domain: c.primary_domain, name: c.name, organization_id: c.id, account_stage_id: null, label_ids: labelsFor('accounts', i + 1), source: 'api', owner_id: null, created_at: ago(62), phone: c.phone, num_contacts: people.length, last_activity_date: people.map((p) => p.last_activity_date ?? '').sort().at(-1) || null };
  });

  const campaigns: ApolloEmailerCampaign[] = SEQUENCES.map((s, i) => {
    const mine = messages.filter((m) => m.emailer_campaign_id === seqId(i + 1));
    const uniq = (f: (m: ApolloEmailerMessage) => boolean) => new Set(mine.filter(f).map((m) => m.contact_id)).size;
    const [contacted, bounced, replied, demoed, unsub] = [uniq(() => true), uniq((m) => m.bounce === true), uniq((m) => m.replied === true), uniq((m) => m.demoed === true), uniq((m) => m.reply_class === 'unsubscribe')];
    const delivered = contacted - bounced;
    return {
      id: seqId(i + 1), name: s.name, archived: false, active: s.active, created_at: ago(s.createdDaysAgo), last_used_at: mine.map((m) => m.completed_at!).sort().at(-1) ?? null, user_id: null, label_ids: [], num_steps: s.steps.length,
      max_emails_per_day: 25, mark_finished_if_reply: true, unique_scheduled: 0, unique_delivered: delivered, unique_bounced: bounced, unique_replied: replied, unique_demoed: demoed, unique_unsubscribed: unsub,
      bounce_rate: contacted ? bounced / contacted : 0, reply_rate: delivered ? replied / delivered : 0, demo_rate: delivered ? demoed / delivered : 0,
    };
  });

  const sequences: ApolloSequenceDetail[] = SEQUENCES.map((s, i) => {
    const seq = i + 1;
    const inSeq = ENROLLMENTS.filter((e) => e.seq === seq);
    const steps: ApolloEmailerStep[] = s.steps.map((st, j) => {
      const pos = j + 1;
      const at = inSeq.filter((e) => e.done + 1 === pos);
      return {
        id: stepId(seq, pos), emailer_campaign_id: seqId(seq), position: pos, wait_time: st.wait, wait_mode: 'day', type: st.type, note: st.note ?? null, priority: st.type === 'manual_email' ? null : 'medium', auto_skip_in_x_days: null,
        counts: { active: at.filter((e) => e.status === 'active').length, paused: at.filter((e) => e.status === 'paused').length, finished: inSeq.filter((e) => e.done >= pos).length, bounced: messages.filter((m) => m.emailer_step_id === stepId(seq, pos) && m.bounce).length, spam_blocked: 0, hard_bounced: 0, not_sent: 0 },
      };
    });
    const emails = s.steps.map((st, j) => ({ st, pos: j + 1 })).filter((x) => x.st.type === 'manual_email');
    const touches: ApolloEmailerTouch[] = emails.map(({ pos }) => ({ id: mockId('touch', seq * 16 + pos), emailer_step_id: stepId(seq, pos), emailer_template_id: mockId('template', seq * 16 + pos), status: 'to_be_reviewed', type: pos === 1 ? 'new_thread' : 'reply_to_thread', include_signature: true }));
    const templates: ApolloEmailerTemplate[] = emails.map(({ st, pos }) => ({ id: mockId('template', seq * 16 + pos), subject: st.subject ?? '', body_text: st.body ?? '', body_html: null }));
    return { emailer_campaign: campaigns[i], emailer_steps: steps, emailer_touches: touches, emailer_templates: templates };
  });

  const labels: ApolloLabel[] = LISTS.map((l, i) => ({ id: labelId(i), name: l.name, modality: l.modality, cached_count: l.members.length, created_at: ago(l.createdDaysAgo), updated_at: ago(Math.min(l.createdDaysAgo, 2)), user_id: null }));

  const tasks: ApolloTask[] = TASKS.map(([p, type, dueIn, priority, title, note, status], i) => {
    const due = dueIn === 0 ? new Date(new Date(now).setUTCHours(23, 0, 0, 0)).toISOString() : ago(-dueIn, 15);
    const e = ENROLLMENTS.find((x) => x.p === p);
    return {
      id: mockId('task', i + 1), user_id: null, emailer_campaign_id: note.startsWith('Step') && e ? seqId(e.seq) : null, created_at: ago(Math.max(2, -dueIn + 2)), completed_at: status === 'completed' ? ago(-dueIn) : null, skipped_at: status === 'skipped' ? ago(-dueIn) : null,
      due_at: due, due_date: due.slice(0, 10), type, priority, status: status ?? 'scheduled', title, note, contact_id: mockId('contact', p), person_id: personNo(p).person.id, account_id: mockId('account', personNo(p).companyNo), organization_id: personNo(p).person.organization_id, opportunity_id: null,
    };
  });

  const calls: ApolloPhoneCall[] = CALLS.map(([p, days, status, minutes, note], i) => ({
    id: mockId('call', i + 1), user_id: null, account_id: mockId('account', personNo(p).companyNo), contact_id: mockId('contact', p), inbound: false, start_time: ago(days, 16), end_time: new Date(new Date(ago(days, 16)).getTime() + minutes * 60_000).toISOString(), status, note_text: note, phone_call_outcome_id: null,
  }));

  const deals: ApolloOpportunity[] = DEALS.map(([c, name, amount, stage, probability, closeIn, next], i) => ({
    id: mockId('deal', i + 1), owner_id: null, amount, closed_date: ago(-closeIn), account_id: mockId('account', c), is_closed: false, is_won: null, name, stage_name: stage, opportunity_stage_id: null, created_at: ago(20 - i * 4), next_step: next, next_step_date: ago(-4 - i), deal_probability: probability, forecast_category: 'pipeline', last_activity_date: ago(5 + i),
  }));

  return { contacts, accounts, labels, campaigns, sequences, messages, tasks, calls, deals };
}
