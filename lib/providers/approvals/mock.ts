import 'server-only';
import { BANNED_PHRASES } from '@/lib/guards/banned-phrases';
import type { GuardContext, ProofFact } from '@/lib/guards/types';
import { footer } from '@/lib/drafts/footer';
import { company } from '../apollo/fixtures/companies';
import { SENDER } from '../apollo/fixtures/engagement';
import { daysAgo, mockId } from '../apollo/fixtures/ids';
import { personNo } from '../apollo/fixtures/people';
import { mockWorld } from '../apollo/mock';
import type { ApprovalsSource, DraftApproval, DraftDecision, DraftFacts, DraftSource, ReplyThread, TriageLabel } from './types';

/**
 * MOCK: drafts, reply threads and past decisions. No model wrote these texts and no mailbox was read. Three drafts fail a rule on
 * purpose. The checks themselves are real: they run the platform's deterministic guards (lib/outbound/workspace/checks.ts).
 */
const MODEL = 'gemini-3.8-flash (mock)';
const MODEL_FALLBACK = 'gemini-3.5-flash-lite, fallback (mock)';

/** MOCK: demo proof items, not Brain records: the codes say so. Anonymized descriptors only, because this repository is public. */
const PROOF: ProofFact[] = [
  { id: 'p-exit', code: 'MOCK-1', resultText: '400+ app OutSystems estate production-ready in 6 weeks', metric: '70% lower operating cost', anonDescriptor: 'a global workforce company', clientName: null, naming: 'anonymized', status: 'active', expiresAt: null },
  { id: 'p-test', code: 'MOCK-2', resultText: 'Regression suite run time cut from 3 days to 4 hours', metric: null, anonDescriptor: 'a US health network', clientName: null, naming: 'anonymized', status: 'active', expiresAt: null },
  { id: 'p-old', code: 'MOCK-3', resultText: '40% fewer platform licences', metric: null, anonDescriptor: 'a regional insurer', clientName: null, naming: 'anonymized', status: 'stale', expiresAt: null },
];

type Cite = { proof?: string; signal?: string };
type DraftRow = {
  kind: 'email' | 'reply'; p: number; seq?: [n: number, step: number]; reason: string; subject: string; body: string; cites: Cite[]; signal?: { summary: string; url: string; days: number };
  extra?: DraftSource[]; confidence: number; model?: string; hours: number; lock?: string; angle: string;
};

const job = (n: number, path: string) => `https://careers.${company(n).primary_domain}/jobs/${path}`;

const DRAFTS: DraftRow[] = [
  {
    kind: 'email', p: 10, seq: [1, 3], hours: 2, confidence: 88, angle: 'migration lead follow-up',
    reason: 'Fernlight posted a migration lead role 4 days ago and step 3 is due tomorrow',
    subject: 'Re: Your platform hiring and your OutSystems estate',
    body: 'Hi Ignacio,\n\nThe migration lead role suggests the OutSystems question is now funded.\n\nFor a global workforce company we took a 400+ app estate to production-ready code in 6 weeks. The first step was one app whose licence renewed next.\n\nIs there an app like that on your list this quarter? If so, a 2-week Sprint Zero would show the path.',
    cites: [{ proof: 'p-exit' }, { signal: 's' }], signal: { summary: 'Job post: OutSystems to .NET Migration Lead', url: job(4, '105'), days: 4 },
  },
  {
    kind: 'email', p: 40, seq: [3, 3], hours: 5, confidence: 81, angle: 'test automation bottleneck',
    reason: 'Thistledown is hiring for application modernization and this person owns test automation',
    subject: 'Re: Release testing at Thistledown Diagnostics',
    body: 'Hi Clementine,\n\nModernizing an application usually means the old regression suite stops being useful at the worst time.\n\nFor a US health network we brought the suite run from 3 days to 4 hours, starting with the flow that broke most often.\n\nWhich flow is that for your team?',
    cites: [{ proof: 'p-test' }, { signal: 's' }], signal: { summary: 'Job post: Application Modernization Manager', url: job(15, '117'), days: 11 },
  },
  {
    kind: 'email', p: 37, seq: [1, 1], hours: 6, confidence: 62, angle: 'licence savings',
    reason: 'Thistledown runs OutSystems and is hiring an OutSystems architect',
    subject: 'OutSystems licences at Thistledown',
    body: 'Hi Cassius,\n\nYou are hiring an OutSystems architect, so the platform is clearly still carrying weight.\n\nA regional insurer ended up with 40% fewer platform licences after moving its busiest apps off.\n\nWould a 2-week Sprint Zero on one app be useful?',
    cites: [{ proof: 'p-old' }, { signal: 's' }], signal: { summary: 'Job post: OutSystems Architect', url: job(15, '118'), days: 25 },
  },
  {
    kind: 'email', p: 6, seq: [3, 1], hours: 8, confidence: 55, model: MODEL_FALLBACK, angle: 'weekly releases',
    reason: 'Bramblewick moved to weekly releases 13 days ago and is hiring for release automation',
    subject: 'Weekly releases at Bramblewick Cloud',
    body: 'Hi Callum,\n\nMoving to weekly releases puts the whole load on regression testing.\n\nTeams like yours cut regression time by 63% with suites that update themselves.\n\nWould a look at one release cycle help?',
    cites: [{ signal: 's' }], signal: { summary: 'News: Bramblewick Cloud moves to weekly releases', url: 'https://industrywire.example/2026/bramblewick-cloud-moves-to-weekly-releases', days: 13 },
  },
  {
    kind: 'email', p: 19, seq: [1, 1], hours: 20, confidence: 84, angle: 'tech lead hiring',
    reason: 'Lintel and Loam is hiring an OutSystems tech lead and this person owns the platform budget',
    subject: 'Your OutSystems tech lead search',
    body: 'Hi Gideon,\n\nOutSystems tech leads are hard to hire, and the search often starts a wider question about the platform.\n\nWe took a 400+ app estate to production-ready code in 6 weeks for a global workforce company.\n\nWould a 2-week Sprint Zero on your inspections app help you compare both paths?',
    cites: [{ proof: 'p-exit' }, { signal: 's' }], signal: { summary: 'Job post: OutSystems Tech Lead', url: job(8, '110'), days: 15 },
  },
  {
    kind: 'email', p: 21, seq: [1, 1], hours: 26, confidence: 70, angle: 'closing software rebuild', lock: 'client',
    reason: 'Gableworth matched the PropTech filters of the pilot list',
    subject: 'Closing workflow at Gableworth',
    body: 'Hi Cormac,\n\nClosing software tends to collect workarounds around the core system.\n\nWe took a 400+ app estate to production-ready code in 6 weeks for a global workforce company.\n\nWould a 2-week Sprint Zero on one workflow be useful?',
    cites: [{ proof: 'p-exit' }],
  },
  {
    kind: 'reply', p: 9, hours: 1, confidence: 90, angle: 'data parity',
    reason: 'they asked how old and new systems stay in step during a move',
    subject: 'Re: Your platform hiring and your OutSystems estate',
    body: 'Hi Rosalind,\n\nGood question. We run both systems side by side, copy each change across, and compare the records every night. A workflow moves over only when the comparison is clean.\n\nOn the estate I mentioned, 400+ apps were production-ready in 6 weeks with that approach.\n\nWould it help to walk your team through the comparison step? I can do a 30-minute call.',
    cites: [{ proof: 'p-exit' }],
  },
  {
    kind: 'reply', p: 33, hours: 3, confidence: 64, angle: 'pilot timing',
    reason: 'they asked when a pilot could start and which flow to pick',
    subject: 'Re: Release testing at Wrenfield Health',
    body: 'Hi Barnaby,\n\nThe check-in flow is a good first choice, because the last rollback touched it.\n\nWe could start the pilot on [confirm: start date]. I will check with the delivery team before you plan around it.\n\nShall I set up 20 minutes with your release manager?',
    cites: [], extra: [{ key: 'A1', label: 'Account fact', claim: 'The last rollback touched check-ins', source_url: 'https://industrywire.example/2026/wrenfield-health-patient-app-outage-delays-check-ins', fetched_at: daysAgo(2, 11), confidence: 84 }],
  },
  {
    kind: 'reply', p: 28, hours: 22, confidence: 86, angle: 'referral thanks',
    reason: 'they named the right person and offered an introduction',
    subject: 'Re: Release testing at Parcelwren',
    body: 'Hi Ingrid,\n\nThank you, that is kind. An introduction to your director of engineering would be welcome.\n\nHere is a line you can forward: we build regression suites that keep pace with weekly releases, and we start with the flow that breaks most often.\n\nNo rush on your side.',
    cites: [],
  },
];

const hoursAgo = (h: number) => new Date(Date.now() - h * 36e5).toISOString();
const draftId = (i: number) => `draft-${i + 1}`;

type ThreadRow = { p?: number; from?: [name: string, email: string]; days: number; label: TriageLabel; why: string; confidence: number; subject: string; text: string; handled?: boolean; draft?: number };
const THREADS: ThreadRow[] = [
  { p: 9, days: 0.1, label: 'needs_reply', why: 'Asks a direct question about the method', confidence: 93, draft: 7, subject: 'Re: Your platform hiring and your OutSystems estate', text: 'Thanks for the note.\n\nHow do you keep the old and the new system in step while you move? We settle payments every night, so a gap is not an option.\n\nRosalind' },
  { p: 33, days: 0.3, label: 'needs_reply', why: 'Asks for a pilot date and a suggestion', confidence: 90, draft: 8, subject: 'Re: Release testing at Wrenfield Health', text: 'This is timely. If we ran a pilot, when could you start, and which flow would you take first?\n\nBarnaby' },
  { p: 23, days: 1, label: 'escalate', why: 'A C-level contact asks about price and contract terms', confidence: 88, subject: 'Re: Dispatch platform hiring at Drayhollow Freight', text: 'Before the scoping call, please confirm your day rate and whether you accept our standard contract.\n\nHollis' },
  { p: 28, days: 1, label: 'needs_reply', why: 'Refers us to a colleague and offers an introduction', confidence: 91, draft: 9, subject: 'Re: Release testing at Parcelwren', text: 'I am not the right person, but our director of engineering is. Happy to introduce you. What should I tell them?\n\nIngrid' },
  { from: ['Parcelwren calendar', 'calendar@parcelwren.example'], days: 2, label: 'fyi', why: 'Calendar acceptance, nothing to answer', confidence: 97, subject: 'Accepted: scoping call', text: 'The invitation "Scoping call" was accepted.' },
  { from: ['Low-Code Weekly', 'digest@lowcodeweekly.example'], days: 3, label: 'ignore', why: 'Newsletter with a list-unsubscribe header', confidence: 99, subject: 'Low-Code Weekly: issue 212', text: 'This week: five platform updates and a webinar.' },
  { p: 27, days: 6, label: 'no_reply', why: 'Out of office with a return date', confidence: 98, handled: true, subject: 'Automatic reply: Dispatch platform hiring at Parcelwren', text: 'I am out of the office and back next week. For urgent matters contact the service desk.' },
  { p: 1, days: 28, label: 'needs_reply', why: 'Wants to meet', confidence: 95, handled: true, subject: 'Re: Your platform hiring and your OutSystems estate', text: 'Happy to talk. We have two OutSystems apps that worry me. Can you do Thursday?\n\nDalia' },
  { p: 14, days: 33, label: 'no_reply', why: 'Not interested', confidence: 96, handled: true, subject: 'Re: Your platform hiring and your OutSystems estate', text: 'Not interested at the moment, thank you.' },
  { p: 30, days: 40, label: 'no_reply', why: 'Asked to be removed: the domain was suppressed', confidence: 99, handled: true, subject: 'Re: Dispatch platform hiring at Saltmarrow Logistics', text: 'Please remove me and my company from your list.' },
];

/** Draft rows point at threads by the thread's own position, so both directions stay in step. */
const threadIdOfDraft = (n: number) => `thread-${THREADS.findIndex((t) => t.draft === n) + 1}`;

const REJECTED: [seq: number, days: number][] = [[1, 47], [2, 44], [3, 51], [1, 33], [3, 17], [1, 11], [2, 9]];

export class MockApprovalsSource implements ApprovalsSource {
  readonly mode = 'mock' as const;

  async listPending(): Promise<DraftApproval[]> {
    return DRAFTS.map((d, i) => {
      const { person, companyNo } = personNo(d.p);
      const proofs = d.cites.flatMap((c) => PROOF.filter((p) => p.id === c.proof));
      const thread = d.kind === 'reply' ? THREADS.find((t) => t.draft === i + 1) : undefined;
      const sources: DraftSource[] = [
        ...(thread ? [{ key: 'M1', label: 'Their message', claim: thread.text.split('\n').filter(Boolean).slice(0, 2).join(' '), source_url: null, fetched_at: daysAgo(thread.days), confidence: null }] : []),
        ...(d.signal ? [{ key: 'S1', label: 'Signal', claim: d.signal.summary, source_url: d.signal.url, fetched_at: daysAgo(1, 11), confidence: 92 }] : []),
        ...proofs.map((p, j) => ({ key: `P${j + 1}`, label: `Proof ${p.code}${p.status === 'active' ? '' : ` (${p.status})`}`, claim: `${p.resultText}, ${p.anonDescriptor}`, source_url: null, fetched_at: null, confidence: null })),
        ...(d.extra ?? []),
      ];
      return {
        id: draftId(i), kind: d.kind, person: { id: person.id, name: person.name, title: person.title }, company: { id: company(companyNo).id, name: company(companyNo).name }, recipient: person.email!,
        sequence: d.seq ? { id: mockId('sequence', d.seq[0]), name: mockWorld().campaigns[d.seq[0] - 1].name, step: d.seq[1] } : null,
        reason: d.reason, draft_subject: d.subject, draft_body: d.body + (d.kind === 'email' ? footer('Outbound team') : ''), sources,
        triage_label: thread?.label ?? null, triage_reason: thread?.why ?? null, confidence: d.confidence, model: d.model ?? MODEL, created_at: hoursAgo(d.hours), thread_id: thread ? threadIdOfDraft(i + 1) : null,
      };
    });
  }

  async factsFor(id: string): Promise<DraftFacts | null> {
    const i = DRAFTS.findIndex((_, n) => draftId(n) === id);
    if (i < 0) return null;
    const d = DRAFTS[i];
    const { person, companyNo } = personNo(d.p);
    const c = company(companyNo);
    const context: Omit<GuardContext, 'draft' | 'killSwitch'> = {
      phase: 'draft',
      citations: d.cites.map((x) => ({ proofItemId: x.proof ?? null, signalId: x.signal ?? null, sourceUrl: x.signal ? d.signal!.url : null, claimText: '' })),
      proofItems: PROOF,
      signals: d.signal ? [{ id: 's', summary: d.signal.summary, sourceUrl: d.signal.url, detectedAt: daysAgo(d.signal.days), status: 'active' }] : [],
      clientNames: [company(9).name, company(14).name],
      account: { name: c.name, region: 'US', country: c.country, locks: d.lock ? [{ lockType: d.lock, until: null, heldBy: 'Account manager' }] : [] },
      recipient: { email: person.email, domain: c.primary_domain ?? '', suppressedEmail: null, suppressedDomain: null },
      history: { angles: [] },
      enrollment: { activeElsewhere: null },
      mailbox: { sentToday: 6, dailyCap: 25, bounceRate: 0.02, bounceThreshold: 0.05, status: 'active' },
      bannedPhrases: [...BANNED_PHRASES],
      signalMaxAgeDays: 60,
    };
    return { context, reply: d.kind === 'reply' ? { original_from: person.email!, newer_message: false } : null };
  }

  async listThreads(): Promise<ReplyThread[]> {
    const world = mockWorld();
    return THREADS.map((t, i) => {
      const who = t.p ? personNo(t.p) : null;
      const [name, email] = who ? [who.person.name, who.person.email!] : t.from!;
      const contact = who ? world.contacts.find((c) => c.person_id === who.person.id) : null;
      const received = t.days < 1 ? hoursAgo(t.days * 24) : daysAgo(t.days);
      const outgoing = world.messages.filter((m) => contact && m.contact_id === contact.id && m.completed_at! < received);
      return {
        id: `thread-${i + 1}`, subject: t.subject, person: who ? { id: who.person.id, name, title: who.person.title } : null, company: who ? { id: company(who.companyNo).id, name: company(who.companyNo).name } : null,
        from_name: name, from_email: email, received_at: received, triage_label: t.label, triage_reason: t.why, triage_confidence: t.confidence, draft_id: t.draft ? draftId(t.draft - 1) : null, handled_at: t.handled ? daysAgo(Math.max(t.days - 1, 0)) : null,
        messages: [
          ...outgoing.map((m) => ({ id: m.id, direction: 'out' as const, from_name: SENDER.name, from_email: SENDER.email, to_email: email, sent_at: m.completed_at!, body_text: (m.body_text ?? '').replaceAll('{{first_name}}', who!.person.first_name).replace('{{signal_line}}', 'I saw the platform roles your team opened.') })),
          { id: `in-${i + 1}`, direction: 'in' as const, from_name: name, from_email: email, to_email: SENDER.email, sent_at: received, body_text: t.text },
        ],
      };
    });
  }

  async listDecisions(): Promise<DraftDecision[]> {
    // Every email in the mock history was approved by a person first; every fourth one was edited before approval.
    const sent = mockWorld().messages.map((m, i): DraftDecision => ({ id: `dec-${m.id}`, sequence_id: m.emailer_campaign_id, kind: 'email', outcome: i % 4 === 2 ? 'edited' : 'approved', decided_at: m.completed_at! }));
    return [...sent, ...REJECTED.map(([seq, days], i): DraftDecision => ({ id: `rej-${i + 1}`, sequence_id: mockId('sequence', seq), kind: 'email', outcome: 'rejected', decided_at: daysAgo(days) }))];
  }
}
