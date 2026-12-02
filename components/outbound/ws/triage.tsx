import { Tag, type Tone } from '@/components/Tag';
import type { TriageLabel } from '@/lib/providers/approvals/types';

export const TRIAGE: Record<TriageLabel, { label: string; tone: Tone }> = {
  needs_reply: { label: 'Needs reply', tone: 'primary' }, escalate: { label: 'Escalate', tone: 'danger' }, fyi: { label: 'FYI', tone: 'neutral' }, no_reply: { label: 'No reply', tone: 'neutral' }, ignore: { label: 'Ignore', tone: 'muted' },
};
export const TriageTag = ({ label }: { label: TriageLabel }) => <Tag tone={TRIAGE[label].tone}>{TRIAGE[label].label}</Tag>;
