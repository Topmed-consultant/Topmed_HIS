import type { Audience, Lang } from './errors';
export const HELP_LANG_KEY = 'tm.helpLang';
/** Help always opens in English. Only a language the person picked themselves on this device is remembered. */
export function initialLang(_audience: Audience, read: () => string | null = () => { try { return localStorage.getItem(HELP_LANG_KEY); } catch { return null; } }): Lang {
  const v = read();
  return v === 'ar' ? 'ar' : 'en';
}
