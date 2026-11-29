import { Tag, type Tone } from './Tag';

const TONES: Record<string, Tone> = {
  pass: 'success', passed: 'success', active: 'success', approved: 'success', sent: 'success', verified: 'success', done: 'success',
  fail: 'danger', failed: 'danger', blocked: 'danger', rejected: 'danger', stale: 'warning', conflicted: 'danger', bounced: 'danger',
  stopped: 'neutral', queued: 'muted', researching: 'primary', running: 'primary', pending: 'warning', draft: 'muted', paused: 'warning', frozen: 'danger',
  warn: 'warning', review: 'warning', retired: 'muted', excluded: 'neutral',
};

/** Status always shown as a word, never colour alone (UI.md accessibility). */
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Tag tone={TONES[status] ?? 'neutral'}>{label ?? status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, ' ')}</Tag>;
}
