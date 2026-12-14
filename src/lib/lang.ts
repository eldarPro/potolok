// The app language on the first launch: the phone's own if the app speaks it.

export const LANG_KEY = 'app_lang';
export const LANG_CODES = ['ru', 'en', 'uk', 'pl', 'de', 'fr', 'es', 'tr'] as const;
export type LangCode = typeof LANG_CODES[number];

/** Phones set to a language the app lacks, where masters mostly read this one instead */
const NEAREST: Record<string, LangCode> = { be: 'ru', kk: 'ru', ky: 'ru', tg: 'ru', hy: 'ru', az: 'tr', ca: 'es', gl: 'es', eu: 'es', lb: 'de', rm: 'de' };

export const isLang = (s: string | null): s is LangCode => !!s && (LANG_CODES as readonly string[]).includes(s);

/** The first of the phone's languages the app speaks (or a close one); English otherwise */
export function pickLang(tags: readonly string[]): LangCode {
  const bases = tags.map(t => t.trim().toLowerCase().split(/[-_]/)[0]);
  return bases.find(isLang) ?? bases.map(b => NEAREST[b]).find(Boolean) ?? 'en';
}

interface Store { get(k: string): string | null; set(k: string, v: string): void }

/**
 * Fixes the language once, before anything is seeded in it. A phone that already
 * has data stayed in Russian all along (the old default), so it keeps it.
 */
export function ensureAppLang(store: Store, tags: readonly string[], legacy: boolean): LangCode {
  const saved = store.get(LANG_KEY);
  if (isLang(saved)) return saved;
  const lang = legacy ? 'ru' : pickLang(tags);
  store.set(LANG_KEY, lang);
  return lang;
}
