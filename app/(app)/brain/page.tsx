import Link from 'next/link';
import { Card, PageTitle, S } from '@/components/design';
import { AddProofButton, ProofVault } from '@/components/brain/ProofVault';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';

export const metadata = { title: 'Brain · GTM Engine' };

/** Brain (design/screens/Brain.dc.html): proof vault, offerings, ICPs and personas, competitors, voices and rules. */
export default async function BrainPage(props: PageProps<'/brain'>) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const tab = typeof sp.tab === 'string' ? sp.tab : 'proof';
  const db = await createClient();
  const [{ data: proofs }, { data: offers }, { data: cites }, { data: icps }, { data: personas }, { data: comps }, { data: voice }] = await Promise.all([
    db.from('proof_items').select('id, code, offer_id, result_text, metric, baseline, anon_descriptor, client_name, naming, source_url, expires_at, status, verified_at').order('code'),
    db.from('offers').select('id, code, name, family, buyer_trigger').order('code'),
    db.from('citations').select('proof_item_id, artifact_version_id, artifact_versions(artifacts(status))'),
    db.from('icp_segments').select('id, name, rules, offer_id'), db.from('personas').select('id, name, pains'),
    db.from('competitors').select('id, name, notes, battlecard'), db.from('voice_profiles').select('owner, rules, banned_phrases'),
  ]);
  const used = new Map<string, { drafts: number; blocked: number }>();
  for (const c of cites ?? []) {
    if (!c.proof_item_id) continue;
    const st = ((c.artifact_versions as unknown as { artifacts: { status: string } } | null)?.artifacts?.status) ?? '';
    const u = used.get(c.proof_item_id) ?? { drafts: 0, blocked: 0 };
    u.drafts++; if (st === 'pending_approval' || st === 'blocked') u.blocked++;
    used.set(c.proof_item_id, u);
  }
  const canEdit = user.roles.some((r) => ['admin', 'manager', 'content'].includes(r));
  const TABS = [['proof', `Proof vault · ${proofs?.length ?? 0}`], ['offers', `Offerings · ${offers?.length ?? 0}`], ['icp', 'ICPs and personas'], ['competitors', 'Competitors'], ['voice', 'Voices and rules']];
  return (
    <main style={{ ...S.main, gap: 16 }}>
      <PageTitle title="Offerings and proof" sub="Every number in anything external must map to an active proof item with a source." actions={canEdit ? <AddProofButton offers={offers ?? []} /> : null} />
      <nav aria-label="Brain sections" style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap' }}>
        {TABS.map(([k, l]) => <Link key={k} href={`/brain?tab=${k}`} aria-current={k === tab ? 'page' : undefined} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', borderBottom: `2px solid ${k === tab ? 'var(--color-primary)' : 'transparent'}`, color: k === tab ? 'var(--color-primary-strong)' : 'var(--color-text-secondary)', font: '600 14px Inter,sans-serif', marginBottom: -1 }}>{l}</Link>)}
      </nav>
      {tab === 'proof' && <ProofVault proofs={(proofs ?? []).map((p) => ({ ...p, used: used.get(p.id) ?? { drafts: 0, blocked: 0 }, offerName: offers?.find((o) => o.id === p.offer_id)?.name ?? '' }))} canEdit={canEdit} />}
      {tab === 'offers' && (
        <div className="card" style={{ ...S.card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Offering', 'Family', 'Buyer trigger', 'Active proof'].map((h) => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
            <tbody>{(offers ?? []).map((o) => <tr key={o.id}><td style={{ ...S.td, fontWeight: 600, color: 'var(--color-heading)' }}>{o.name}</td><td style={S.td}>{o.family}</td><td style={S.td}>“{o.buyer_trigger}”</td><td style={S.td}>{(proofs ?? []).filter((p) => p.offer_id === o.id && p.status === 'active').length}</td></tr>)}</tbody>
          </table>
          <p style={{ ...S.muted, padding: '0 10px 10px' }}>Names are proposals pending the marketing manager&apos;s confirmation; codes are internal.</p>
        </div>
      )}
      {tab === 'icp' && (
        <>
          <Card title="ICP segments">{(icps ?? []).map((i) => <div key={i.id} style={{ marginTop: 10, fontSize: 13 }}><strong style={{ color: 'var(--color-heading)' }}>{i.name}</strong> · {offers?.find((o) => o.id === i.offer_id)?.name}<div style={S.muted}>{Object.entries(i.rules as Record<string, unknown>).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')}</div></div>)}</Card>
          <Card title="Personas"><ul style={{ paddingLeft: 18, fontSize: 13, lineHeight: '22px' }}>{(personas ?? []).map((p) => <li key={p.id}><strong style={{ color: 'var(--color-heading)' }}>{p.name}</strong>: {(p.pains as string[]).join('; ')}</li>)}</ul></Card>
        </>
      )}
      {tab === 'competitors' && <Card title="Competitors (fictional)"><ul style={{ paddingLeft: 18, fontSize: 13, lineHeight: '22px' }}>{(comps ?? []).map((c) => <li key={c.id}><strong style={{ color: 'var(--color-heading)' }}>{c.name}</strong>: {c.notes} <span style={S.muted}>Win: {(c.battlecard as { win?: string }).win} · Lose: {(c.battlecard as { lose?: string }).lose}</span></li>)}</ul></Card>}
      {tab === 'voice' && <Card title="Voices and rules">{(voice ?? []).map((v) => <div key={v.owner} style={{ marginTop: 10, fontSize: 13 }}><strong style={{ color: 'var(--color-heading)' }}>{v.owner === 'brand' ? 'Brand voice' : v.owner}</strong><div>{Object.entries(v.rules as Record<string, unknown>).map(([k, x]) => `${k.replace(/_/g, ' ')}: ${String(x)}`).join(' · ')}</div><div style={S.muted}>Banned phrases: {v.banned_phrases.join(', ')}</div></div>)}</Card>}
    </main>
  );
}
