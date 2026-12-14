import { describe, expect, it } from 'vitest';
import { CURRENCY_KEY, UNITS_KEY, ensureRegionDefaults, loadCurrency, loadUnits, projectCurrency, sumByCurrency } from './currency';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), m };
};

describe('first launch', () => {
  it('takes the currency and units from the phone region', () => {
    const s = store();
    ensureRegionDefaults('en', s, ['en-US']);
    expect(loadCurrency(s)).toBe('USD');
    expect(loadUnits(s)).toBe('imperial');
  });
  it('a phone with older data priced in roubles', () => {
    const s = store({ ceiling_projects: '[]' });
    ensureRegionDefaults('de', s, ['de-DE']);
    expect(loadCurrency(s)).toBe('RUB');
    expect(loadUnits(s)).toBe('metric');
  });
  it('never overwrites the choice', () => {
    const s = store({ [CURRENCY_KEY]: 'PLN', [UNITS_KEY]: 'metric' });
    ensureRegionDefaults('en', s, ['en-US']);
    expect(loadCurrency(s)).toBe('PLN');
  });
  it('reads junk as roubles and metres', () => {
    const s = store({ [CURRENCY_KEY]: 'rub', [UNITS_KEY]: 'x' });
    expect(loadCurrency(s)).toBe('RUB');
    expect(loadUnits(s)).toBe('metric');
  });
});

describe('project currency', () => {
  it('is the project’s own, else the master’s', () => {
    expect(projectCurrency({ currency: 'EUR' }, 'RUB')).toBe('EUR');
    expect(projectCurrency({}, 'PLN')).toBe('PLN');
    expect(projectCurrency(null, 'PLN')).toBe('PLN');
  });
  it('sums apart by currency', () => {
    const rows = [{ c: 'RUB', v: 100 }, { c: 'EUR', v: 5 }, { c: 'RUB', v: 50 }];
    expect(sumByCurrency(rows, r => r.c, r => r.v)).toEqual([['RUB', 150], ['EUR', 5]]);
  });
});
