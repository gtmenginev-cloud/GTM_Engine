'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Button } from '@/components/Button';
import { Drawer } from '@/components/Drawer';
import { createCampaign } from '@/lib/actions/outbound';

export function NewCampaignButton({ offers, parents }: { offers: { id: string; name: string }[]; parents: { id: string; name: string; offer_id: string }[] }) {
  const [open, setOpen] = useState(false);
  const [offerId, setOfferId] = useState(offers[0]?.id ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = (fd: FormData) =>
    start(async () => {
      const r = await createCampaign({
        offerId, parentId: (fd.get('parent') as string) || null, name: String(fd.get('name')), region: (fd.get('region') as string) || null,
        creditBudget: Number(fd.get('budget') || 0), brief: (fd.get('brief') as string) || null,
      });
      if (!r.ok) setErr(r.error);
      else router.push(`/outbound/${r.id}?tab=brief`);
    });
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>New campaign</Button>
      {open && (
        <Drawer title="New campaign" onClose={() => setOpen(false)}>
          <form action={submit} className="stack" style={{ gap: 12 }}>
            <label className="field">Offering
              <select className="input" value={offerId} onChange={(e) => setOfferId(e.target.value)}>{offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            </label>
            <label className="field">Parent campaign (leave empty for a campaign; pick one for a sub-campaign)
              <select className="input" name="parent" defaultValue="">
                <option value="">None: this is a campaign</option>
                {parents.filter((p) => p.offer_id === offerId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="field">Name<input className="input" name="name" required minLength={2} placeholder="e.g. Credit unions, wave 1" /></label>
            <label className="field">Region<input className="input" name="region" defaultValue="US" /></label>
            <label className="field">Credit budget (Firecrawl and Apollo credits for this campaign)<input className="input" name="budget" type="number" min={0} defaultValue={200} /></label>
            <label className="field">Brief<textarea className="input" name="brief" rows={4} placeholder="Who, why now, what we offer" /></label>
            <p className="muted-sm" style={{ margin: 0 }}>The research recipe starts from the offer template; you can override it on the next screen.</p>
            {err && <div role="alert" className="tag tag--danger" style={{ whiteSpace: 'normal' }}>{err}</div>}
            <Button variant="primary" type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create and edit recipe'}</Button>
          </form>
        </Drawer>
      )}
    </>
  );
}
