import { PageHeader } from '@/components/PageHeader';
import { ProofVault } from '@/components/brain/ProofVault';
import { requireUser } from '@/lib/auth/session';
import { createClient } from '@/lib/db/server';

export const metadata = { title: 'Brain · GTM Engine' };

export default async function BrainPage() {
  const user = await requireUser();
  const db = await createClient();
  const [{ data: proofs }, { data: offers }, { data: cites }] = await Promise.all([
    db.from('proof_items').select('id, code, offer_id, result_text, metric, baseline, anon_descriptor, client_name, naming, source_url, expires_at, status, verified_at').order('code'),
    db.from('offers').select('id, code, name, family, buyer_trigger').order('code'),
    db.from('citations').select('proof_item_id, artifact_version_id'),
  ]);
  const used = new Map<string, number>();
  for (const c of cites ?? []) if (c.proof_item_id) used.set(c.proof_item_id, (used.get(c.proof_item_id) ?? 0) + 1);
  return (
    <main style={{ flex: '1 1 480px', minWidth: 0, maxWidth: 1240, padding: 24, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <PageHeader title="Offerings and proof" subtitle="Every number in anything external must map to an active proof item with a source. Changing an item re-checks every draft that cites it." />
      <ProofVault proofs={(proofs ?? []).map((p) => ({ ...p, usedIn: used.get(p.id) ?? 0, offerName: offers?.find((o) => o.id === p.offer_id)?.name ?? '' }))} offers={offers ?? []} canEdit={user.roles.some((r) => ['admin', 'manager', 'content'].includes(r))} />
    </main>
  );
}
