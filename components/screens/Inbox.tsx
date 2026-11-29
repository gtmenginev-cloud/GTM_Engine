'use client';

import { useState } from 'react';
import { Button } from '@/components/Button';
import { Grid } from '@/components/Grid';
import { Tag } from '@/components/Tag';
import { PageFrame } from '@/components/shell/PageFrame';
import { routes } from '@/lib/routes';
import './Inbox.css';

type Guard = { name: string; detail: string; blocking?: boolean };

const baseGuards: Guard[] = [
  { name: 'ICP fit', detail: 'FinTech, US, revenue from a public source' },
  { name: 'Account lock', detail: 'cold; no client, partner, referral or inbound owner' },
  { name: 'Signal age', detail: 'under 60 days' },
  { name: 'Suppression', detail: 'contact and domain clear' },
  { name: 'Anti-slop', detail: '0 banned phrases, no em dashes, under 90 words' },
  { name: 'Message history', detail: 'angle not sent to this contact before' },
  { name: 'Caps and region', detail: '12 of 30 sends today from this inbox; US policy' },
];
const proofOk: Guard = { name: 'Proof lock', detail: 'every number maps to an active proof item' };
const proofStale: Guard = { name: 'Proof lock', detail: 'cites PV-A4-01, which is stale; send blocked', blocking: true };

type Draft = {
  account: string;
  who: string;
  age: string;
  confidence: string;
  subject: string;
  words: number;
  signal: string;
  proof: string;
  body: string;
  guards: Guard[];
};

const drafts: Draft[] = [
  {
    account: 'FinEdge Corp', who: 'VP Engineering', age: '2m', confidence: '86',
    subject: 'OutSystems maintenance roles at FinEdge', words: 78,
    signal: '4 roles mention OutSystems and Java migration, posted 6 days ago, confidence 94', proof: 'active',
    body: 'Hi Priya,\n\nSaw FinEdge is hiring four engineers to keep OutSystems running while you move to Java microservices [1]. Running both at once is usually where data-parity bugs creep in.\n\nWe helped a global workforce company move 400+ OutSystems apps and cut platform operating cost by 70%, production-ready in 6 weeks [2].\n\nWould a 2-week Sprint Zero to map your migration path be useful? Happy to share our low-code exit blueprint first.\n\nAftab',
    guards: [proofOk, ...baseGuards],
  },
  {
    account: 'Halcyon Payments', who: 'CTO', age: '6m', confidence: '81',
    subject: 'Three OutSystems roles at Halcyon', words: 71,
    signal: '3 OutSystems migration roles, posted 2 days ago, confidence 90', proof: 'active',
    body: 'Hi Marcus,\n\nNoticed Halcyon opened three roles to migrate OutSystems apps to .NET [1]. Teams in that spot usually find the hard part is recovering the business logic, not the rewrite.\n\nWe moved a 400+ app OutSystems estate for a global workforce company and cut operating cost by 70% [2].\n\nWorth a 20-minute call on how we would sequence yours?\n\nAftab',
    guards: [proofOk, ...baseGuards],
  },
  {
    account: 'Corvel Health', who: 'Head of IT', age: '9m', confidence: '62',
    subject: 'Your OutSystems renewal', words: 74,
    signal: 'Visited the OutSystems migration page 3 times this week', proof: 'stale since 20 Nov',
    body: 'Hi Dana,\n\nYour team has been reading about OutSystems migration this week [1]. With renewal season close, many teams compare a rewrite against another licence term.\n\nWe cut platform operating cost by 70% for a 400+ app estate [2].\n\nWould a short cost comparison help before your renewal?\n\nAftab',
    guards: [proofStale, ...baseGuards],
  },
];

const isBlocked = (d: Draft) => d.guards.some((g) => g.blocking);

type Result = 'approved' | 'rejected' | null;

function ResultBanner({ result, blocked }: { result: Exclude<Result, null>; blocked: boolean }) {
  const ok = result === 'approved' && !blocked;
  const text =
    result === 'approved'
      ? blocked
        ? 'Cannot send: refresh proof PV-A4-01 first.'
        : 'Approved. Guards re-checked; send queued for 9:40 AM recipient time.'
      : 'Rejected. Your reason is saved and shapes the next draft for this account.';
  return (
    <div role="status" className={`inbox__banner inbox__banner--${ok ? 'ok' : 'bad'}`}>
      {text}
    </div>
  );
}

export function Inbox() {
  const [pick, setPick] = useState(0);
  const [tab, setTab] = useState<'mine' | 'others'>('mine');
  const [result, setResult] = useState<Result>(null);
  const sel = drafts[pick];
  const blocked = isBlocked(sel);

  return (
    <PageFrame
      active="inbox"
      home={routes.homeCampaign}
      person="Mauli"
      role="Campaigns and data"
      scope="A4 OutSystems Exit"
      layout="bare"
      ask={{
        context: 'Inbox · OutSystems wave 3',
        question: 'What differs between the 12 drafts in this cohort?',
        answer:
          'All 12 share the same structure and proof. They differ in the signal line (8 cite job posts, 3 cite site visits, 1 cites a new CTO) and in first names. One draft is blocked because it cites a stale proof item.',
      }}
    >
      <section aria-label="Inbox items" className="inbox__list">
        <div style={{ padding: '16px 14px 8px' }}>
          <h1 style={{ font: '700 20px var(--font-display)', margin: '0 0 10px' }}>Inbox</h1>
          <div role="tablist" aria-label="Inbox filter" className="seg">
            <button type="button" role="tab" aria-selected={tab === 'mine'} className="seg__btn" style={{ minHeight: 32, padding: '0 10px' }} onClick={() => setTab('mine')}>
              Mine · 9
            </button>
            <button type="button" role="tab" aria-selected={tab === 'others'} className="seg__btn" style={{ minHeight: 32, padding: '0 10px' }} onClick={() => setTab('others')}>
              Waiting on others · 5
            </button>
          </div>
        </div>
        <div className="inbox__group">OUTBOUND EMAIL · COHORT OF 12</div>
        {drafts.map((d, i) => {
          const bad = isBlocked(d);
          return (
            <button
              key={d.account}
              type="button"
              className="inbox__item"
              aria-current={i === pick ? 'true' : undefined}
              onClick={() => { setPick(i); setResult(null); }}
            >
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong className="strong">{d.account}</strong>
                <span style={{ color: 'var(--color-text-muted)' }}>{d.age}</span>
              </span>
              <span style={{ display: 'block' }}>{d.who} · from Aftab</span>
              <span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: bad ? 'var(--color-danger)' : 'var(--color-success)' }}>
                {bad ? 'Blocked: cites a stale proof item' : 'All guards passed'}
              </span>
            </button>
          );
        })}
        <div className="inbox__group">LINKEDIN POST</div>
        <div className="inbox__static">
          <strong className="strong">Low-code exit: data-parity bugs</strong>
          <div>Waiting on Principal Architect · 1 day</div>
          <a href="#" style={{ fontWeight: 600 }}>Nudge author</a>
        </div>
        <div className="inbox__group">WARM REFERRAL</div>
        <div className="inbox__static">
          <strong className="strong">Intro to Meridian VP Engineering</strong>
          <div>Waiting on QA Lead · Slack card sent 2 days ago</div>
        </div>
        <div className="inbox__group">FOLLOW-UP</div>
        <div className="inbox__static" style={{ borderBottom: 0 }}>
          <strong className="strong">Recap to Brightline PropTech</strong>
          <div>Waiting on Rohan · from call transcript</div>
        </div>
      </section>

      <section aria-label="Selected item" className="inbox__detail">
        {result && <ResultBanner result={result} blocked={blocked} />}
        <div className="row-between">
          <div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              <Tag>A4 OutSystems Exit</Tag>
              <Tag tone="neutral">Wave 3 · step 1</Tag>
              <Tag tone="warning">Sample data</Tag>
            </div>
            <h2 style={{ font: '600 20px var(--font-display)' }}>Email to {sel.who}, {sel.account}</h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Sends from aftab@indexnine.tech via Microsoft 365 · approver: Aftab, delegated to Mauli for step 1
            </p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="muted-sm">Confidence</div>
            <div style={{ font: '700 24px var(--font-display)', color: 'var(--color-heading)' }}>{sel.confidence}</div>
          </div>
        </div>

        <Grid min={320}>
          <article className="card" style={{ padding: 20 }}>
            <div className="muted-sm">Subject</div>
            <div className="strong" style={{ fontSize: 15, margin: '2px 0 14px' }}>{sel.subject}</div>
            <div style={{ fontSize: 15, lineHeight: '24px', color: 'var(--color-heading)', whiteSpace: 'pre-line' }}>{sel.body}</div>
            <div className="muted-sm" style={{ marginTop: 14 }}>
              {sel.words} words · plain text · unsubscribe line and postal address added at send
            </div>
          </article>
          <div className="stack" style={{ gap: 16 }}>
            <article className="card">
              <h3 style={{ font: '600 15px var(--font-display)', margin: '0 0 8px' }}>Evidence</h3>
              <div style={{ fontSize: 13, lineHeight: '20px', padding: '8px 0', borderBottom: '1px solid var(--color-divider)' }}>
                <strong className="strong">[1] Signal</strong> · {sel.signal}
              </div>
              <div style={{ fontSize: 13, lineHeight: '20px', padding: '8px 0' }}>
                <strong className="strong">[2] Proof PV-A4-01</strong> · 400+ app OutSystems estate, 70% lower operating cost,
                production-ready in 6 weeks · naming: anonymized · status:{' '}
                <span style={{ fontWeight: 600, color: blocked ? 'var(--color-danger)' : 'var(--color-success)' }}>{sel.proof}</span>
              </div>
            </article>
            <article className="card">
              <h3 style={{ font: '600 15px var(--font-display)', margin: '0 0 8px' }}>
                Guards · {blocked ? '1 blocking issue' : `${sel.guards.length} of ${sel.guards.length} passed`}
              </h3>
              <ul className="plain-list stack" style={{ gap: 6, fontSize: 13 }}>
                {sel.guards.map((g) => (
                  <li key={g.name} style={{ display: 'flex', gap: 8 }}>
                    <span aria-hidden="true" style={{ fontWeight: 700, color: g.blocking ? 'var(--color-danger)' : 'var(--color-success)' }}>
                      {g.blocking ? '!' : '✓'}
                    </span>
                    <span><strong className="strong">{g.name}</strong> · {g.detail}</span>
                  </li>
                ))}
              </ul>
              <p className="muted-sm" style={{ margin: '10px 0 0' }}>All guards run again in the second before sending.</p>
            </article>
          </div>
        </Grid>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className={`btn btn--lg ${blocked ? 'btn--disabled' : 'btn--primary'}`}
            aria-disabled={blocked}
            onClick={() => setResult('approved')}
          >
            Approve and send
          </button>
          <Button size="lg">Edit</Button>
          <Button size="lg" variant="danger-outline" onClick={() => setResult('rejected')}>Reject with reason</Button>
          <div style={{ flex: 1 }} />
          <Button size="lg" variant="soft">Approve 10 similar after review</Button>
        </div>
      </section>
    </PageFrame>
  );
}
