'use client';

import { Button } from '@/components/Button';
import type { StepStats } from '@/lib/outbound/workspace/loaders';
import { LINKEDIN_LABEL, MAX_WAIT_DAYS, STEP_LABEL, stepDays, type LinkedInAction, type UiStep } from '@/lib/outbound/workspace/steps';

const blank = (kind: 'email' | 'call' | 'linkedin' | 'wait'): UiStep => {
  const id = `new-${crypto.randomUUID()}`;
  return kind === 'email' ? { id, kind, subject: '', body: '' } : kind === 'call' ? { id, kind, note: '' } : kind === 'linkedin' ? { id, kind, action: 'connect', note: '' } : { id, kind, days: 3 };
};

/** Steps of a sequence, read-only without `onChange`. Controlled: the screen owns the steps, the errors and saving. */
export function SequenceStepEditor({ steps, stats, errors = {}, onChange }: { steps: UiStep[]; stats: StepStats; errors?: Record<string, string>; onChange?: (s: UiStep[]) => void }) {
  const days = stepDays(steps);
  const patch = (id: string, p: Partial<UiStep>) => onChange!(steps.map((s) => (s.id === id ? ({ ...s, ...p } as UiStep) : s)));
  const move = (i: number, by: number) => {
    const next = [...steps];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange!(next);
  };
  return (
    <div className="stack" style={{ gap: 12 }}>
      <ol className="ob-steps">
        {steps.map((s, i) => {
          const name = `${STEP_LABEL[s.kind]}, position ${i + 1}`;
          const err = errors[s.id];
          const errId = err ? `err-${s.id}` : undefined;
          const st = stats[s.id];
          return (
            <li key={s.id} className={`ob-step${s.kind === 'wait' ? ' ob-step--wait' : ''}`}>
              <span className="ob-step__day">{s.kind === 'wait' ? '' : `Day ${days[i]}`}</span>
              <div className="stack" style={{ gap: 6 }}>
                {s.kind === 'wait' ? (
                  onChange ? <label className="row muted">Wait <input type="number" className="input" style={{ width: 70 }} min={1} max={MAX_WAIT_DAYS} value={Number.isNaN(s.days) ? '' : s.days} aria-describedby={errId} aria-invalid={Boolean(err)} onChange={(e) => patch(s.id, { days: e.target.valueAsNumber })} /> days</label> : <span className="muted">Wait {s.days} {s.days === 1 ? 'day' : 'days'}</span>
                ) : (
                  <>
                    <span className="strong">{STEP_LABEL[s.kind]}{s.kind === 'linkedin' && !onChange && `: ${LINKEDIN_LABEL[s.action].toLowerCase()}`}</span>
                    {s.kind === 'linkedin' && onChange && <select className="input" style={{ maxWidth: 260 }} aria-label={`Action of ${name}`} value={s.action} onChange={(e) => patch(s.id, { action: e.target.value as LinkedInAction })}>{Object.entries(LINKEDIN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                    {s.kind === 'email' ? (
                      onChange ? (
                        <>
                          <input className="input" aria-label={`Subject of ${name}`} placeholder="Subject (empty replies in the same thread)" value={s.subject} aria-describedby={errId} aria-invalid={Boolean(err)} onChange={(e) => patch(s.id, { subject: e.target.value })} />
                          <textarea className="input" rows={5} aria-label={`Body of ${name}`} value={s.body} aria-describedby={errId} aria-invalid={Boolean(err)} onChange={(e) => patch(s.id, { body: e.target.value })} />
                        </>
                      ) : <div><div>{s.subject || <span className="muted">Replies in the same thread</span>}</div><p className="muted ob-mail__body">{s.body}</p></div>
                    ) : onChange ? <textarea className="input" rows={2} aria-label={`Note of ${name}`} placeholder="What to do" value={s.note} onChange={(e) => patch(s.id, { note: e.target.value })} /> : s.note && <span className="muted">{s.note}</span>}
                    {st && <span className="ob-stats"><span><b>{st.active}</b> waiting here</span><span><b>{st.finished}</b> done</span>{s.kind === 'email' && <><span><b>{st.replied}</b> replied</span><span><b>{st.bounced}</b> bounced</span></>}</span>}
                  </>
                )}
                {err && <span id={errId} className="ob-err">{err}</span>}
              </div>
              {onChange && (
                <span className="ob-step__tools">
                  <button type="button" className="ob-icon" aria-label={`Move up: ${name}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="ob-icon" aria-label={`Move down: ${name}`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="ob-icon" aria-label={`Remove: ${name}`} onClick={() => onChange(steps.filter((x) => x.id !== s.id))}>×</button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {errors._ && <span className="ob-err" role="alert">{errors._}</span>}
      {onChange && (
        <div className="row" role="group" aria-label="Add a step">
          <span className="muted">Add</span>
          {(['email', 'call', 'linkedin', 'wait'] as const).map((k) => <Button key={k} size="sm" variant="soft" onClick={() => onChange([...steps, blank(k)])}>{STEP_LABEL[k]}</Button>)}
        </div>
      )}
    </div>
  );
}
