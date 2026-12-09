'use client';

import { useSyncExternalStore } from 'react';
import { THEME_COOKIE, type Theme } from './theme';

/** Top-bar switch between light and dark for every screen (D57). The <html> data-theme attribute is the truth. */
const EVENT = 'gtm-theme-change';
const read = (): Theme => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, read, () => 'light' as Theme);
  const dark = theme === 'dark';
  const pick = (t: Theme) => {
    document.cookie = `${THEME_COOKIE}=${t}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.setAttribute('data-theme', t);
    window.dispatchEvent(new Event(EVENT));
  };
  return (
    // Icon only, so the top bar still fits on one row; the accessible name and tooltip say what it does.
    <button type="button" className="btn btn--secondary btn--lg topbar__theme" aria-pressed={dark} aria-label="Dark theme" title={dark ? 'Dark theme on: switch to light' : 'Dark theme off: switch to dark'} onClick={() => pick(dark ? 'light' : 'dark')}>
      <span aria-hidden="true">{dark ? '☀' : '☾'}</span>
    </button>
  );
}
