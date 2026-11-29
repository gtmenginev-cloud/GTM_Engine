'use client';

import { useMemo, useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { SectionCard } from '@/components/SectionCard';
import { Tag } from '@/components/Tag';
import { saveRecipeLevel } from '@/lib/actions/outbound';
import type { EffectiveRecipe, QuestionOverride, ResearchQuestion } from '@/lib/research/schema';

type Editable = Pick<ResearchQuestion, 'key' | 'question' | 'extraction_instruction' | 'stage' | 'ttl_days' | 'answer_type'> & { pass_rule: string; enum_values: string; enabled: boolean };
const EDIT_FIELDS = ['question', 'extraction_instruction', 'stage', 'ttl_days', 'pass_rule', 'enum_values', 'enabled'] as const;

const toEditable = (q: ResearchQuestion, enabled = true): Editable => ({
  key: q.key, question: q.question, extraction_instruction: q.extraction_instruction, stage: q.stage, ttl_days: q.ttl_days, answer_type: q.answer_type,
  pass_rule: q.pass_rule ? JSON.stringify(q.pass_rule) : '', enum_values: (q.enum_values ?? []).join(', '), enabled,
});

/**
 * Recipe editor: shows the effective recipe (offer › campaign › sub-campaign) and edits only this campaign's level.
 * Inherited questions are saved as field-level overrides; `enabled: false` removes a question at this level.
 */
export function RecipeEditor({ campaignId, ownLevel, effective, ownQuestions, ownOverrides, canEdit }: {
  campaignId: string; ownLevel: 'campaign' | 'subcampaign'; effective: EffectiveRecipe; ownQuestions: unknown[]; ownOverrides: Record<string, unknown>; canEdit: boolean;
}) {
  const own = ownQuestions as QuestionOverride[];
  // The base for each inherited question is the effective question minus this level's override.
  const disabledHere = own.filter((q) => q.enabled === false).map((q) => q.key);
  const initial = useMemo(() => effective.questions.map((q) => toEditable(q)), [effective]);
  const [rows, setRows] = useState<Editable[]>(initial);
  const [removed] = useState<string[]>(disabledHere);
  const [overridesText, setOverridesText] = useState(JSON.stringify(ownOverrides, null, 2));
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const update = (key: string, patch: Partial<Editable>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const save = () =>
    start(async () => {
      try {
        const overrides = overridesText.trim() ? JSON.parse(overridesText) : {};
        const out: QuestionOverride[] = [];
        for (const r of rows) {
          const orig = initial.find((i) => i.key === r.key);
          const ownPrev = own.find((o) => o.key === r.key);
          // Questions defined at this level are written in full; inherited ones only as changed fields.
          const isOwnNew = !orig || (effective.origin[r.key] === ownLevel && Boolean(ownPrev?.question));
          const o: Record<string, unknown> = { ...(ownPrev ?? {}), key: r.key };
          for (const f of EDIT_FIELDS) {
            const changed = !orig || orig[f] !== r[f];
            if (!changed && !isOwnNew) continue;
            if (f === 'pass_rule') o.pass_rule = r.pass_rule ? JSON.parse(r.pass_rule) : undefined;
            else if (f === 'enum_values') o.enum_values = r.enum_values ? r.enum_values.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
            else o[f] = r[f];
          }
          if (!orig) Object.assign(o, { answer_type: r.answer_type, sources: [{ kind: 'firecrawl_search', query_template: `"{company}" ${r.question.replace(/\?$/, '')}` }], why: [], est_credits: { firecrawl: 2, apollo: 0 } });
          if (Object.keys(o).length > 1) out.push(o as QuestionOverride);
        }
        for (const k of removed) if (!out.some((o) => o.key === k)) out.push({ key: k, enabled: false } as QuestionOverride);
        const res = await saveRecipeLevel({ campaignId, questions: out, overrides });
        setMsg(res.ok ? { ok: true, text: 'Recipe saved. New runs use it; cached answers stay until they expire.' } : { ok: false, text: res.error });
      } catch (e) {
        setMsg({ ok: false, text: `Not saved: ${(e as Error).message}` });
      }
    });

  const addQuestion = (fd: FormData) => {
    const key = String(fd.get('key')).trim();
    if (!/^[a-z][a-z0-9_]*$/.test(key) || rows.some((r) => r.key === key)) return setMsg({ ok: false, text: 'Key must be unique snake_case.' });
    setRows((rs) => [...rs, { key, question: String(fd.get('question')), extraction_instruction: 'Quote the sentence that proves it and give its URL.', stage: 2, ttl_days: 90, answer_type: 'text', pass_rule: '', enum_values: '', enabled: true }]);
    setEditing(key);
  };

  return (
    <SectionCard title="Research recipe" subtitle={`Inherited: offer template${ownLevel === 'subcampaign' ? ' › campaign' : ''}. You are editing the ${ownLevel === 'subcampaign' ? 'sub-campaign' : 'campaign'} level; changes override by question key.`}>
      <ol className="stack" style={{ gap: 8, paddingLeft: 18, marginTop: 12 }}>
        {rows.map((r) => (
          <li key={r.key} style={{ opacity: r.enabled ? 1 : 0.55 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span>
                <strong className="strong">{r.question}</strong>{' '}
                <Tag tone="muted">Stage {r.stage}</Tag> <Tag tone={effective.origin[r.key] === 'offer' ? 'neutral' : 'primary'}>{effective.origin[r.key] ?? ownLevel}</Tag>
                {r.pass_rule && <span className="muted-sm"> · Pass: {r.pass_rule}</span>}
                {!r.enabled && <span className="muted-sm"> · disabled at this level</span>}
              </span>
              {canEdit && (
                <span className="row">
                  <Button size="sm" onClick={() => setEditing(editing === r.key ? null : r.key)}>{editing === r.key ? 'Done' : 'Edit'}</Button>
                  <Button size="sm" onClick={() => update(r.key, { enabled: !r.enabled })}>{r.enabled ? 'Disable here' : 'Enable'}</Button>
                </span>
              )}
            </div>
            {editing === r.key && (
              <div className="stack" style={{ gap: 8, margin: '8px 0', padding: 12, background: 'var(--color-surface-muted)', borderRadius: 6 }}>
                <label className="field">Question<input className="input" value={r.question} onChange={(e) => update(r.key, { question: e.target.value })} /></label>
                <label className="field">How to answer (sent to the model)<textarea className="input" rows={2} value={r.extraction_instruction} onChange={(e) => update(r.key, { extraction_instruction: e.target.value })} /></label>
                <div className="row">
                  <label className="field">Stage<select className="input" value={r.stage} onChange={(e) => update(r.key, { stage: Number(e.target.value) as 0 | 1 | 2 })}><option value={1}>1 cheap web</option><option value={2}>2 full recipe</option></select></label>
                  <label className="field">Keep answer (days)<input className="input" type="number" min={1} value={r.ttl_days} onChange={(e) => update(r.key, { ttl_days: Number(e.target.value) })} /></label>
                  <label className="field">Allowed values (enum)<input className="input" value={r.enum_values} onChange={(e) => update(r.key, { enum_values: e.target.value })} /></label>
                </div>
                <label className="field">Pass rule (JSON: {'{"in":["Confirmed","Likely"]}'} or {'{"min":50000000,"max":500000000}'}; empty = no rule)<input className="input" value={r.pass_rule} onChange={(e) => update(r.key, { pass_rule: e.target.value })} /></label>
              </div>
            )}
          </li>
        ))}
      </ol>
      {canEdit && (
        <>
          <form action={addQuestion} className="row" style={{ marginTop: 12 }}>
            <input className="input" name="key" placeholder="new_question_key" required style={{ maxWidth: 200 }} />
            <input className="input" name="question" placeholder="Question to research" required style={{ flex: 1, minWidth: 220 }} />
            <Button type="submit">Add question</Button>
          </form>
          <details style={{ marginTop: 12 }}>
            <summary className="muted-sm" style={{ cursor: 'pointer' }}>ICP overrides at this level (region, size, revenue band, personas, exclusions)</summary>
            <textarea className="input" rows={6} value={overridesText} onChange={(e) => setOverridesText(e.target.value)} style={{ fontFamily: 'monospace', marginTop: 6 }} />
            <p className="muted-sm">Effective: {JSON.stringify(effective.overrides)}</p>
          </details>
          <div className="row" style={{ marginTop: 12 }}>
            <Button variant="primary" onClick={save} disabled={pending}>{pending ? 'Saving…' : 'Save recipe'}</Button>
            {msg && <span role="status" className={`tag tag--${msg.ok ? 'success' : 'danger'}`} style={{ whiteSpace: 'normal' }}>{msg.text}</span>}
          </div>
        </>
      )}
    </SectionCard>
  );
}
