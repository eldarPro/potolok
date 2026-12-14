import { describe, expect, it } from 'vitest';
import { LANG_KEY, ensureAppLang, pickLang } from './lang';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) };
};

describe('app language on the first launch', () => {
  it('takes the first phone language the app speaks', () => {
    expect(pickLang(['de-AT', 'en-US'])).toBe('de');
    expect(pickLang(['it-IT', 'fr-FR'])).toBe('fr');
    expect(pickLang(['pt_BR'])).toBe('en');
    expect(pickLang([])).toBe('en');
  });
  it('a close language where the app lacks the phone’s own', () => {
    expect(pickLang(['kk-KZ'])).toBe('ru');
    expect(pickLang(['ca-ES'])).toBe('es');
  });
  it('remembers the pick and never changes a saved one', () => {
    const s = store();
    expect(ensureAppLang(s, ['pl-PL'], false)).toBe('pl');
    expect(s.get(LANG_KEY)).toBe('pl');
    expect(ensureAppLang(store({ [LANG_KEY]: 'tr' }), ['de-DE'], false)).toBe('tr');
  });
  it('a phone with older data stays in Russian', () => {
    expect(ensureAppLang(store(), ['de-DE'], true)).toBe('ru');
  });
});
