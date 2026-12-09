'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useTransition, type CSSProperties } from 'react';
import { S } from '@/components/design';
import { approveDraft, approveSimilar, editDraft, nudgeApprover, rejectDraft, simulateReply } from '@/lib/actions/inbox';
import { mainBody, wordCount } from '@/lib/guards/deterministic';
import { GUARD_LABEL, type GuardName } from '@/lib/guards/types';
import type { InboxItem } from '@/lib/inbox/load';
import { JUDGE_SKIPPED_DETAIL } from '@/lib/integrations/n8n/fence';
import { accountPath } from '@/lib/routes';

/** Inbox (design/screens/Inbox.dc.html): list column with cohort groups, selected draft with evidence and guards. */
const isOpen = (i: InboxItem) => i.status === 'pending_approval';
const grp: CSSProperties = { fontSize: 11, fontWeight: 600, letterSpacing: '.06em', color: 'var(--color-text-muted)', padding: '12px 14px 6px' };
const btn = (bg: string, fg: string, extra: CSSProperties = {}): CSSProperties => ({ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 36, padding: '0 14px', borderRadius: 5, font: '600 13px Inter,sans-serif', border: 0, cursor: 'pointer', background: bg, color: fg, ...extra });
const tag = (bg = 'var(--color-primary-soft)', fg = 'var(--color-primary-strong)'): CSSProperties => ({ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: bg, color: fg, whiteSpace: 'nowrap' });
const age = (iso: string) => { const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
const providerName = (p?: string) => (p === 'graph' ? 'Microsoft 365' : p === 'gmail' ? 'Google Workspace' : p ?? '');
const short = (t: string | null) => (t ?? '').replace('Chief Technology Officer', 'CTO').replace('Chief Financial Officer', 'CFO').replace('Chief Information Officer', 'CIO');

// Items from the static Content and Referral engines (D42), shown in their own groups as in the design.
const STATIC_GROUPS = [
  { label: 'LINKEDIN POST', title: 'Low-code exit: data-parity bugs', sub: 'Waiting on Principal Architect · 1 day', link: 'Nudge author' },
  { label: 'WARM REFERRAL', title: 'Intro to Bluebell VP Engineering', sub: 'Waiting on QA Lead · Slack card sent 2 days ago' },
  { label: 'FOLLOW-UP', title: 'Recap to Marigold PropTech', sub: 'Waiting on Ravi · from call transcript' },
];

export function InboxView({ items: all, selected, cohort, mockMail, testMailbox }: { items: InboxItem[]; selected: string | null; cohort?: string | null; mockMail: boolean; testMailbox: string | null }) {
  const items = useMemo(() => (cohort ? all.filter((i) => i.cohort.includes(cohort)) : all), [all, cohort]);
  const lists = useMemo(() => ({ mine: items.filter((i) => isOpen(i) && i.mine), others: items.filter((i) => isOpen(i) && !i.mine), done: items.filter((i) => !isOpen(i)) }), [items]);
  const initialTab = selected ? (lists.mine.some((i) => i.artifactId === selected) ? 'mine' : lists.others.some((i) => i.artifactId === selected) ? 'others' : 'done') : 'mine';
  const [tab, setTab] = useState<'mine' | 'others' | 'done'>(initialTab);
  const shown = lists[tab];
  const [pick, setPick] = useState<string | null>(selected ?? shown[0]?.artifactId ?? null);
  const sel = items.find((i) => i.artifactId === pick) ?? shown[0] ?? null;
  const groups = useMemo(() => {
    const m = new Map<string, InboxItem[]>();
    for (const i of shown) m.set(i.cohort, [...(m.get(i.cohort) ?? []), i]);
    return [...m.entries()];
  }, [shown]);
  const router = useRouter();
  const activeSend = items.some((i) => i.touch?.status === 'queued');
  useEffect(() => {
    if (!activeSend) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [activeSend, router]);

  return (
    <>
      <section aria-label="Inbox items" style={{ flex: '1 1 320px', maxWidth: 360, background: 'var(--color-surface)', borderRight: '1px solid var(--color-border)', alignSelf: 'stretch' }}>
        <div style={{ padding: '16px 14px 8px' }}>
          <h1 style={{ font: '700 20px Montserrat,sans-serif', margin: '0 0 10px', color: 'var(--color-heading)' }}>Inbox</h1>
          {cohort && <p style={{ fontSize: 13, margin: '0 0 10px' }}><span style={tag()}>Cohort: {cohort}</span> <Link href="/inbox">Show all</Link></p>}
          <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['mine', 'others', 'done'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setPick(lists[t][0]?.artifactId ?? null); }}
                style={btn(tab === t ? 'var(--color-primary-soft)' : 'var(--color-surface-muted)', tab === t ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)', { minHeight: 32, padding: '0 10px' })}>
                {t === 'mine' ? `Mine · ${lists.mine.length}` : t === 'others' ? `Waiting on others · ${lists.others.length}` : `Decided · ${lists.done.length}`}
              </button>
            ))}
          </div>
        </div>
        {groups.map(([cohort, xs]) => (
          <div key={cohort}>
            <div style={grp}>OUTBOUND EMAIL · {xs.length === 1 ? '1 DRAFT' : `COHORT OF ${xs.length}`}</div>
            {xs.map((d) => {
              const fails = d.guards.filter((g) => g.result === 'fail' && g.phase === 'draft');
              const on = sel?.artifactId === d.artifactId;
              return (
                <button key={d.artifactId} type="button" onClick={() => setPick(d.artifactId)} aria-current={on ? 'true' : undefined}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: '12px 14px', border: 0, borderBottom: '1px solid var(--color-divider)', borderLeft: `3px solid ${on ? 'var(--color-primary)' : 'transparent'}`, background: on ? 'var(--color-primary-soft)' : 'var(--color-surface)', fontFamily: 'Inter,sans-serif', fontSize: 13, color: 'var(--color-text)', cursor: 'pointer' }}>
                  <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><strong style={{ color: 'var(--color-heading)' }}>{d.account.name}</strong><span style={{ color: 'var(--color-text-muted)' }}>{age(d.createdAt)}</span></span>
                  <span style={{ display: 'block' }}>{short(d.person?.title ?? null) || 'No contact'}{d.approverName ? ` · from ${d.approverName.split(' ')[0]}` : ''}</span>
                  <span style={{ display: 'block', marginTop: 4, fontWeight: 600, color: isOpen(d) ? (fails.length ? 'var(--color-danger)' : 'var(--color-success)') : 'var(--color-text-secondary)' }}>
                    {isOpen(d) ? (fails.length ? `Blocked: ${fails[0].guard === 'stale_proof' ? 'cites a stale proof item' : (GUARD_LABEL[fails[0].guard as GuardName] ?? fails[0].guard).toLowerCase()}` : 'All guards passed') : (d.touch?.status ?? d.status).replace('_', ' ')}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
        {!shown.length && <div style={{ padding: '12px 14px', fontSize: 13, color: 'var(--color-text-muted)' }}>Nothing here.</div>}
        {tab !== 'done' && !cohort && STATIC_GROUPS.map((g) => (
          <div key={g.label}>
            <div style={grp}>{g.label}</div>
            <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--color-divider)', fontSize: 13 }}><strong style={{ color: 'var(--color-heading)' }}>{g.title}</strong><div>{g.sub}</div>{g.link && <span style={{ fontWeight: 600, color: 'var(--color-primary)' }}>{g.link}</span>}</div>
          </div>
        ))}
      </section>
      {sel ? <Detail key={sel.artifactId + sel.version + sel.status + (sel.touch?.status ?? '')} item={sel} peers={shown.filter((x) => x.cohort === sel.cohort && x.artifactId !== sel.artifactId && isOpen(x) && !x.guards.some((g) => g.result === 'fail' && g.phase === 'draft')).length} mockMail={mockMail} testMailbox={testMailbox} /> : <div style={{ flex: '999 1 520px', padding: 24, ...S.muted }}>Select an item.</div>}
    </>
  );
}

function Detail({ item, peers, mockMail, testMailbox }: { item: InboxItem; peers: number; mockMail: boolean; testMailbox: string | null }) {
  const [mode, setMode] = useState<'view' | 'edit' | 'reject'>('view');
  const [subject, setSubject] = useState(item.subject);
  const [body, setBody] = useState(item.body);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();
  const draftGuards = item.guards.filter((g) => g.phase === 'draft');
  const sendGuards = item.guards.filter((g) => g.phase === 'send');
  const fails = draftGuards.filter((g) => g.result === 'fail');
  // Skipped-judge rows are hidden, except the real-data fence one: the approver should see why no AI judge ran (D65).
  const shownGuards = draftGuards.filter((g) => g.guard !== 'llm_judge' || g.result !== 'warn' || !/skipped/i.test(g.detail ?? '') || g.detail === JUDGE_SKIPPED_DETAIL);
  const passedN = shownGuards.filter((g) => g.result !== 'fail').length;
  const open = isOpen(item);
  const done = (r: { ok: true } | { ok: false; error: string }, okText: string) => {
    setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    if (r.ok) { setMode('view'); router.refresh(); }
  };
  const main = mainBody(item.body);
  const banner = (ok: boolean, text: string) => <div role="status" style={{ background: ok ? 'var(--color-success-soft)' : 'var(--color-danger-soft)', color: ok ? 'var(--color-success)' : 'var(--color-danger)', border: `1px solid ${ok ? 'var(--color-success-border)' : 'var(--color-danger-border)'}`, borderRadius: 8, padding: '12px 16px', fontSize: 14, fontWeight: 600 }}>{text}</div>;

  return (
    <section aria-label="Selected item" style={{ flex: '999 1 520px', minWidth: 0, padding: 24, display: 'flex', flexDirection: 'column', gap: 16, boxSizing: 'border-box' }}>
      {msg && banner(msg.ok, msg.text)}
      {open && fails.length > 0 && banner(false, `Blocked by ${fails.length} guard${fails.length > 1 ? 's' : ''}: ${fails.map((f) => f.detail).join('; ')}`)}
      {item.touch?.status === 'sent' && banner(true, `Sent ${item.touch.sentAt ? new Date(item.touch.sentAt).toLocaleString() : ''} to ${item.touch.deliveredTo}${item.touch.deliveredTo !== item.person?.email ? ' (test mailbox; the real contact was not emailed)' : ''}${item.touch.provider === 'mock' ? '. MOCK mail provider: not delivered.' : ''}`)}
      {item.touch?.status === 'queued' && banner(true, 'Queued: sending after a last guard check…')}
      {(item.touch?.status === 'failed' || item.touch?.status === 'frozen') && banner(false, `Not sent (${item.touch.status}): ${item.touch.error}`)}

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
            {item.offerName && <span style={tag()}>{item.offerName}</span>}
            <span style={tag('var(--color-surface-muted)', 'var(--color-text-secondary)')}>{item.campaignName ?? 'Outbound'} · step {item.step}</span>
            {item.authorKind === 'claude' && <span style={tag('var(--color-surface-muted)', 'var(--color-text-secondary)')}>Drafted in Claude</span>}
            {item.authorKind === 'automation' && <span style={tag('var(--color-surface-muted)', 'var(--color-text-secondary)')}>Drafted in n8n</span>}
          </div>
          <h2 style={{ font: '600 20px Montserrat,sans-serif', margin: 0, color: 'var(--color-heading)' }}>Email to {short(item.person?.title ?? null) || 'contact'}, <Link href={accountPath(item.account.id)}>{item.account.name}</Link></h2>
          <p style={{ ...S.muted, margin: '4px 0 0' }}>Sends from {item.mailbox?.address ?? 'no mailbox'}{item.mailbox ? ` via ${providerName(item.mailbox.provider)}` : ''} · approver: {item.mine ? 'you' : item.approverName ?? 'unassigned'}</p>
          <p style={{ ...S.muted, margin: '2px 0 0', fontSize: 12 }}>To {item.person?.name} · {item.person?.email ?? 'no email'} · version {item.version}{item.editedBy ? `, edited by ${item.editedBy}` : ''}</p>
        </div>
        <div style={{ textAlign: 'right' }}><div style={{ ...S.muted, fontSize: 12 }}>Confidence</div><div style={{ font: '700 24px Montserrat,sans-serif', color: 'var(--color-heading)' }}>{item.confidence ?? '-'}</div></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', gap: 16, alignItems: 'start' }}>
        <article className="card" style={{ ...S.card, padding: 20 }}>
          {mode === 'edit' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label className="field">Subject<input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
              <label className="field">Body<textarea className="input" rows={14} value={body} onChange={(e) => setBody(e.target.value)} style={{ fontFamily: 'inherit' }} /></label>
              <p style={{ ...S.muted, fontSize: 12, margin: 0 }}>Saving creates version {item.version + 1} and re-runs every guard.</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" style={btn('var(--color-primary)', '#fff')} disabled={pending} onClick={() => start(async () => { const r = await editDraft({ artifactId: item.artifactId, subject, body }); done(r, r.ok && r.failed.length ? `Saved. Guards failed: ${r.failed.join('; ')}` : 'Saved. All guards passed.'); })}>{pending ? 'Checking…' : 'Save and re-check'}</button>
                <button type="button" style={btn('var(--color-surface-strong)', 'var(--color-heading)')} onClick={() => setMode('view')}>Cancel</button>
              </div>
            </div>
          ) : (
            <>
              <div style={{ ...S.muted, fontSize: 12 }}>Subject</div>
              <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-heading)', margin: '2px 0 14px' }}>{item.subject}</div>
              <div style={{ fontSize: 15, lineHeight: '24px', color: 'var(--color-heading)', whiteSpace: 'pre-line' }}>{main}</div>
              <div style={{ ...S.muted, marginTop: 14, fontSize: 12 }}>{wordCount(main)} words · plain text · unsubscribe line and postal address added at send</div>
            </>
          )}
        </article>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <article className="card" style={{ ...S.card, padding: 16 }}>
            <h3 style={{ font: '600 15px Montserrat,sans-serif', margin: '0 0 8px', color: 'var(--color-heading)' }}>Evidence</h3>
            {item.evidence.filter((e, i, a) => a.findIndex((x) => x.label === e.label) === i).map((e, i, arr) => (
              <div key={i} style={{ fontSize: 13, lineHeight: '20px', padding: '8px 0', borderBottom: i < arr.length - 1 ? '1px solid var(--color-divider)' : 0 }}>
                <strong style={{ color: 'var(--color-heading)' }}>[{i + 1}] {e.kind === 'proof' ? `Proof ${e.label}` : e.label}</strong> · {e.kind === 'proof' ? e.text : e.claim}
                {e.kind === 'signal' && e.detectedAt && `, ${Math.floor((Date.now() - new Date(e.detectedAt).getTime()) / 864e5)} days ago`}
                {e.kind === 'proof' && <> · naming: {e.naming?.replace('_', ' ')} · status: <span style={{ color: e.status === 'active' ? 'var(--color-success)' : 'var(--color-danger)', fontWeight: 600 }}>{e.status}</span></>}
                {e.url?.startsWith('http') && <> · <a href={e.url} target="_blank" rel="noopener noreferrer">source</a></>}
              </div>
            ))}
            {!item.evidence.length && <div style={S.muted}>No citations.</div>}
          </article>
          <article className="card" style={{ ...S.card, padding: 16 }}>
            <h3 style={{ font: '600 15px Montserrat,sans-serif', margin: '0 0 8px', color: 'var(--color-heading)' }}>Guards · {passedN} of {shownGuards.length} passed</h3>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 6 }}>
              {shownGuards.map((g) => {
                const s = sendGuards.find((x) => x.guard === g.guard);
                const color = g.result === 'fail' ? 'var(--color-danger)' : g.result === 'warn' ? 'var(--color-warning)' : 'var(--color-success)';
                return (
                  <li key={g.guard} style={{ display: 'flex', gap: 8 }}>
                    <span aria-hidden="true" style={{ fontWeight: 700, color }}>{g.result === 'fail' ? '✗' : g.result === 'warn' ? '!' : '✓'}</span>
                    <span><strong style={{ color: 'var(--color-heading)' }}>{GUARD_LABEL[g.guard as GuardName] ?? g.guard}</strong> · {g.detail}{g.result !== 'pass' && <span className="visually-hidden"> ({g.result})</span>}{s && <span style={{ color: s.result === 'fail' ? 'var(--color-danger)' : 'var(--color-text-muted)' }}> · at send: {s.result}</span>}</span>
                  </li>
                );
              })}
            </ul>
            <p style={{ ...S.muted, margin: '10px 0 0', fontSize: 12 }}>All guards run again in the second before sending.</p>
            {item.externalNotes && (
              <div style={{ marginTop: 12, padding: '10px 12px', background: 'var(--color-warning-soft)', color: 'var(--color-warning)', borderRadius: 8, fontSize: 13 }}>
                <strong>n8n rule check</strong> · {item.externalNotes.replace(/^n8n lint: /, '')}
              </div>
            )}
          </article>
          {item.replies.length > 0 && (
            <article className="card" style={{ ...S.card, padding: 16 }}>
              <h3 style={{ font: '600 15px Montserrat,sans-serif', margin: '0 0 8px', color: 'var(--color-heading)' }}>Replies</h3>
              {item.replies.map((r) => <div key={r.id} style={{ fontSize: 13, marginTop: 6 }}><span style={tag(r.classification ? 'var(--color-success-soft)' : 'var(--color-warning-soft)', r.classification ? 'var(--color-success)' : 'var(--color-warning)')}>{r.classification ? `Classified: ${r.classification.replace('_', ' ')}` : 'Needs classification'}</span> <span style={S.muted}>{new Date(r.receivedAt).toLocaleString()}</span><blockquote className="quote" style={{ marginTop: 4 }}>{r.excerpt}</blockquote></div>)}
            </article>
          )}
        </div>
      </div>

      {open && mode !== 'edit' && (item.mine ? (
        mode === 'reject' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <input className="input" aria-label="Reason for rejecting" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ maxWidth: 420 }} />
            <button type="button" style={btn('var(--color-surface)', 'var(--color-danger)', { border: '1px solid var(--color-border-strong)' })} disabled={pending} onClick={() => start(async () => done(await rejectDraft(item.artifactId, reason), 'Rejected.'))}>Reject draft</button>
            <button type="button" style={btn('var(--color-surface-strong)', 'var(--color-heading)')} onClick={() => setMode('view')}>Cancel</button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" style={btn(fails.length ? 'var(--color-disabled)' : 'var(--color-primary)', '#fff', { cursor: fails.length ? 'not-allowed' : 'pointer' })} disabled={pending || fails.length > 0} onClick={() => start(async () => done(await approveDraft(item.artifactId), `Approved. Sending to ${testMailbox ?? 'the test mailbox'} after the send-time check.`))}>{pending ? 'Working…' : 'Approve and send'}</button>
            <button type="button" style={btn('var(--color-surface-strong)', 'var(--color-heading)')} onClick={() => setMode('edit')}>Edit</button>
            <button type="button" style={btn('var(--color-surface)', 'var(--color-danger)', { border: '1px solid var(--color-border-strong)' })} onClick={() => setMode('reject')}>Reject with reason</button>
            <div style={{ flex: 1 }} />
            {peers > 0 && <button type="button" style={btn('var(--color-primary-soft)', 'var(--color-primary-strong)')} disabled={pending} onClick={() => start(async () => { const r = await approveSimilar(item.artifactId); done(r, r.ok ? `Approved ${r.approved} similar draft${r.approved === 1 ? '' : 's'}${r.skipped ? `; ${r.skipped} skipped` : ''}.` : ''); })}>Approve {peers} similar after review</button>}
          </div>
        )
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button type="button" style={btn('var(--color-surface-strong)', 'var(--color-heading)')} onClick={() => start(async () => done(await nudgeApprover(item.artifactId), `Nudged ${item.approverName ?? 'the approver'}.`))}>Nudge {item.approverName?.split(' ')[0] ?? 'approver'}</button>
          <span style={S.muted}>Addressed to {item.approverName ?? 'someone else'}; only they or their delegate can approve.</span>
        </div>
      ))}

      {mockMail && item.touch?.status === 'sent' && (
        <div className="card" style={{ ...S.card, padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ ...S.muted, fontSize: 12 }}>Developer only (MOCK mail): simulate a reply. It goes through the real classifier and suppression rules.</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="input" aria-label="Simulated reply" value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder='e.g. "Please remove me"' style={{ maxWidth: 420 }} />
            <button type="button" style={btn('var(--color-surface-strong)', 'var(--color-heading)')} disabled={pending || !replyText} onClick={() => start(async () => { const r = await simulateReply(item.touch!.id, replyText); done(r, r.ok ? `Classified: ${r.classification ?? 'needs review'}` : ''); })}>Simulate reply</button>
          </div>
        </div>
      )}
    </section>
  );
}
