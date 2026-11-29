import { PageHeader } from '@/components/PageHeader';
import { SectionCard } from '@/components/SectionCard';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';

export const metadata = { title: 'ICPs and competitors · GTM Engine' };

export default async function MarketPage() {
  await requireUser();
  const db = await createClient();
  const [{ data: icps }, { data: personas }, { data: comps }, { data: offers }, { data: voice }] = await Promise.all([
    db.from('icp_segments').select('id, name, rules, offer_id'), db.from('personas').select('id, name, pains'), db.from('competitors').select('id, name, notes, battlecard'),
    db.from('offers').select('id, name'), db.from('voice_profiles').select('owner, rules, banned_phrases'),
  ]);
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="ICPs and competitors" subtitle="Read by research recipes, gates and the drafting guards." />
      <SectionCard title="ICP segments">{(icps ?? []).map((i) => <div key={i.id} style={{ marginTop: 10 }}><strong className="strong">{i.name}</strong> · {offers?.find((o) => o.id === i.offer_id)?.name}<pre className="muted-sm" style={{ whiteSpace: 'pre-wrap' }}>{JSON.stringify(i.rules, null, 1)}</pre></div>)}</SectionCard>
      <SectionCard title="Personas"><ul style={{ paddingLeft: 18 }}>{(personas ?? []).map((p) => <li key={p.id}><strong className="strong">{p.name}</strong>: {(p.pains as string[]).join('; ')}</li>)}</ul></SectionCard>
      <SectionCard title="Competitors (fictional in this repo)"><ul style={{ paddingLeft: 18 }}>{(comps ?? []).map((c) => <li key={c.id}><strong className="strong">{c.name}</strong>: {c.notes}</li>)}</ul></SectionCard>
      <SectionCard title="Voice and rules">{(voice ?? []).map((v) => <div key={v.owner} style={{ marginTop: 8, fontSize: 13 }}>{JSON.stringify(v.rules)}<div className="muted-sm">Banned: {v.banned_phrases.join(', ')}</div></div>)}</SectionCard>
    </main>
  );
}
