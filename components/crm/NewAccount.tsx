'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { Btn } from '@/components/design';
import { Drawer } from '@/components/Drawer';
import { createAccount } from '@/lib/actions/crm';

export function NewAccountButton() {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <>
      <Btn kind="primary" onClick={() => setOpen(true)}>New account</Btn>
      {open && (
        <Drawer title="New account" onClose={() => setOpen(false)}>
          <form className="stack" style={{ gap: 10 }} action={(fd) => start(async () => {
            const r = await createAccount({ name: String(fd.get('name')), domain: String(fd.get('domain')), industry: (fd.get('industry') as string) || null, employees: fd.get('employees') ? Number(fd.get('employees')) : null, country: (fd.get('country') as string) || null });
            if (!r.ok) setErr(r.error); else { setOpen(false); router.push(`/crm/accounts/${r.id}`); }
          })}>
            <label className="field">Name<input className="input" name="name" required /></label>
            <label className="field">Domain<input className="input" name="domain" required placeholder="example.com" /></label>
            <label className="field">Industry<input className="input" name="industry" /></label>
            <label className="field">Employees<input className="input" name="employees" type="number" min={1} /></label>
            <label className="field">Country<input className="input" name="country" defaultValue="United States" /></label>
            {err && <div role="alert" className="tag tag--danger" style={{ whiteSpace: 'normal' }}>{err}</div>}
            <Btn kind="primary" type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create account'}</Btn>
          </form>
        </Drawer>
      )}
    </>
  );
}
