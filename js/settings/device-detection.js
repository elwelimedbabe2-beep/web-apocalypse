/** Reads what the device prefers. Every function tolerates missing browser APIs. */

/** Arabic and French devices get their language; everything else gets English. */
export function detectLanguage(navigatorLike = globalThis.navigator) {
  const primary = navigatorLike?.languages?.[0] ?? navigatorLike?.language ?? '';
  const base = String(primary).toLowerCase().split(/[-_]/)[0];
  return base === 'ar' || base === 'fr' ? base : 'en';
}

export function createMediaQuery(query, windowLike = globalThis.window) {
  try {
    return windowLike?.matchMedia?.(query) ?? null;
  } catch {
    return null;
  }
}

/** @param {MediaQueryList|null} darkQuery result of the dark color scheme query */
export function detectTheme(darkQuery) {
  if (!darkQuery) return 'dark';
  return darkQuery.matches ? 'dark' : 'light';
}
