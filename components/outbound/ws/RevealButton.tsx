'use client';

import { useTransition } from 'react';
import { revealContact } from '@/lib/actions/outbound-workspace';
import type { PersonRow } from '@/lib/outbound/workspace/types';
import { plural } from './format';
import { dispatch, toast, useWs } from './store';

/** Masked email or phone. Nothing is fetched until the button is pressed, and the button says what it costs. */
export function RevealButton({ person, field, canOperate }: { person: PersonRow; field: 'email' | 'phone'; canOperate: boolean }) {
  const known = useWs().revealed[person.id];
  const [busy, start] = useTransition();
  const value = known?.[field];
  // Plain text, not a mailto: or tel: link. Outreach goes through the approval queue.
  if (value) return <span className="ob-revealed">{value}</span>;
  if (field === 'phone' && known?.phone_pending) return <span className="muted-sm">Phone requested, waiting for Apollo</span>;
  if (value === null || !(field === 'email' ? person.has_email : person.has_phone)) return <span className="muted-sm">None found</span>;

  const cost = field === 'email' ? person.email_cost : person.phone_cost;
  const price = cost ? plural(cost, 'credit') : 'free, saved contact';
  const why = person.block ? `Not available: ${person.block.reason}` : !canOperate ? 'Your role cannot reveal contacts' : null;
  const who = `${person.first_name} ${person.last_name_masked}`;
  return (
    <span className="ob-reveal">
      <span aria-hidden="true" className="ob-mask">{field === 'email' ? '••@••' : '•••'}</span>
      <button type="button" className="ob-reveal__btn" disabled={busy || Boolean(why)} title={why ?? undefined} aria-label={why ? `Reveal ${field} of ${who}. ${why}` : `Reveal ${field} of ${who}: ${price} (mock)`}
        onClick={() => start(async () => {
          const r = await revealContact(person.id, field);
          if (!r.ok) return toast(r.error, { tone: 'error' });
          dispatch({ type: 'reveal', personId: person.id, data: r.data.revealed, credits: r.data.credits });
          toast(`${field === 'email' ? 'Email' : 'Phone'} of ${person.first_name} ${r.data.revealed.last_name} revealed. ${r.data.credits ? `${plural(r.data.credits, 'credit')} (mock, nothing was spent)` : 'No credits'}`);
        })}>
        {busy ? 'Revealing…' : `Reveal · ${cost ? plural(cost, 'credit') : 'free'}`}
      </button>
    </span>
  );
}

/** Full last name after a reveal, masked before. */
export function PersonName({ person }: { person: PersonRow }) {
  const known = useWs().revealed[person.id];
  return <>{person.first_name} {known?.last_name ?? person.last_name_masked}</>;
}
