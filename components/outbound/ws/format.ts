/** Dates and numbers printed the same on the server and in the browser (fixed locale, UTC), so hydration never differs. */
const D = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const DT = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const N = new Intl.NumberFormat('en-US');

export const fmtDate = (iso: string | null | undefined) => (iso ? D.format(new Date(iso)) : '–');
export const fmtDateTime = (iso: string) => `${DT.format(new Date(iso))} UTC`;
export const fmtNum = (n: number | null | undefined) => (n == null ? '–' : N.format(n));
export const fmtMoney = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : `$${Math.round(n / 1e3)}K`);
export const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '–');
export const plural = (n: number, one: string, many = `${one}s`) => `${fmtNum(n)} ${n === 1 ? one : many}`;
