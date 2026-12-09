'use client';

import { useState } from 'react';

/** Copies a note to the clipboard (manual LinkedIn steps, D6: copy, then open LinkedIn yourself). */
export function CopyText({ text, label = 'Copy note' }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="btn btn--sm btn--secondary" onClick={() => navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); })} aria-live="polite">
      {done ? 'Copied' : label}
    </button>
  );
}
