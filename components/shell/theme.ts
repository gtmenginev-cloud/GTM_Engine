/**
 * App-wide light or dark theme (DECISIONS D57). The choice is kept in the `gtm-theme` cookie; THEME_SCRIPT runs in
 * <head> before the first paint and sets data-theme on <html>, so the root layout stays static and nothing flashes
 * (Next guide "Preventing flash before hydration", storing the theme in a cookie).
 */
export type Theme = 'light' | 'dark';
export const THEME_COOKIE = 'gtm-theme';

/** Only the value "dark" switches; anything else in the cookie keeps light. */
export const THEME_SCRIPT = `(function(){try{if(document.cookie.split('; ').indexOf('${THEME_COOKIE}=dark')>=0)document.documentElement.setAttribute('data-theme','dark')}catch(e){}})()`;
