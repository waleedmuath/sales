import type { Presence } from '../context/useServer';

/** The i18n key that says why a phone cannot order from its table yet, or null when it can. */
export const presenceKey = (p: Presence): string | null =>
  p === 'ok' || p === 'unknown' ? null : `pres_${p}`;
