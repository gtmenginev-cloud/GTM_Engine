import type { ApolloEmailerStep, ApolloSequenceDetail, ApolloStepType } from '@/lib/providers/apollo/types';

/**
 * The editor shows waiting as its own step; Apollo stores it on the next step as `wait_time` and `wait_mode`. Pure converters.
 * Every email becomes `manual_email`: a person approves each one, so an automatic email step is never written.
 */
export type LinkedInAction = 'connect' | 'message' | 'view_profile' | 'interact_post';
export type UiStep =
  | { id: string; kind: 'email'; subject: string; body: string }
  | { id: string; kind: 'call'; note: string }
  | { id: string; kind: 'linkedin'; action: LinkedInAction; note: string }
  | { id: string; kind: 'wait'; days: number }
  /** Apollo's free-form task. Kept as it is; the editor does not create it. */
  | { id: string; kind: 'task'; note: string };

export const STEP_LABEL: Record<UiStep['kind'], string> = { email: 'Email', call: 'Call', linkedin: 'LinkedIn task', wait: 'Wait', task: 'Task' };
export const LINKEDIN_LABEL: Record<LinkedInAction, string> = { connect: 'Send a connection request', message: 'Send a message', view_profile: 'View the profile', interact_post: 'React to a post' };
export const MAX_WAIT_DAYS = 60;

const days = (s: Pick<ApolloEmailerStep, 'wait_time' | 'wait_mode'>) => (s.wait_mode === 'day' ? s.wait_time : Math.ceil(s.wait_time / (s.wait_mode === 'hour' ? 24 : 1440)));

export function toUiSteps(d: Pick<ApolloSequenceDetail, 'emailer_steps' | 'emailer_touches' | 'emailer_templates'>): UiStep[] {
  return [...d.emailer_steps].sort((a, b) => a.position - b.position).flatMap((s): UiStep[] => {
    const wait: UiStep[] = days(s) > 0 ? [{ id: `${s.id}-wait`, kind: 'wait', days: days(s) }] : [];
    const note = s.note ?? '';
    if (s.type === 'manual_email' || s.type === 'auto_email') {
      const t = d.emailer_templates.find((x) => x.id === d.emailer_touches.find((y) => y.emailer_step_id === s.id)?.emailer_template_id);
      return [...wait, { id: s.id, kind: 'email', subject: t?.subject ?? '', body: t?.body_text ?? '' }];
    }
    if (s.type === 'call') return [...wait, { id: s.id, kind: 'call', note }];
    if (s.type === 'action_item') return [...wait, { id: s.id, kind: 'task', note }];
    return [...wait, { id: s.id, kind: 'linkedin', action: s.type.replace('linkedin_step_', '') as LinkedInAction, note }];
  });
}

export type ApolloStepInput = { position: number; type: ApolloStepType; wait_time: number; wait_mode: 'day'; note: string | null; subject?: string; body_text?: string };

export function toApolloSteps(steps: UiStep[]): ApolloStepInput[] {
  const out: ApolloStepInput[] = [];
  let wait = 0;
  for (const s of steps) {
    if (s.kind === 'wait') { wait += s.days; continue; }
    const base = { position: out.length + 1, wait_time: wait, wait_mode: 'day' as const };
    if (s.kind === 'email') out.push({ ...base, type: 'manual_email', note: null, subject: s.subject, body_text: s.body });
    else out.push({ ...base, type: s.kind === 'call' ? 'call' : s.kind === 'task' ? 'action_item' : `linkedin_step_${s.action}`, note: s.note || null });
    wait = 0;
  }
  return out;
}

/** Problems by step id, plus `_` for the whole sequence. Empty means it can be saved. */
export function validateSteps(steps: UiStep[]): Record<string, string> {
  const e: Record<string, string> = {};
  const firstEmail = steps.find((s) => s.kind === 'email');
  if (!steps.some((s) => s.kind !== 'wait')) e._ = 'Add at least one email, call or LinkedIn task.';
  for (const s of steps) {
    if (s.kind === 'email' && !s.body.trim()) e[s.id] = 'Write the email body.';
    else if (s.kind === 'email' && s === firstEmail && !s.subject.trim()) e[s.id] = 'The first email needs a subject. Later emails reply in the same thread.';
    else if (s.kind === 'wait' && (!Number.isInteger(s.days) || s.days < 1 || s.days > MAX_WAIT_DAYS)) e[s.id] = `Wait 1 to ${MAX_WAIT_DAYS} days.`;
  }
  const last = steps.at(-1);
  if (last?.kind === 'wait' && !e[last.id]) e[last.id] = 'A sequence cannot end with a wait.';
  return e;
}

/** Day each step happens on, counting enrollment as day 0. */
export function stepDays(steps: UiStep[]): number[] {
  let d = 0;
  return steps.map((s) => (s.kind === 'wait' ? (d += s.days || 0) : d));
}
