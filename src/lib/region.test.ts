import { describe, expect, it } from 'vitest';
import { CURRENCIES, currencyFor, detectRegion, regionDefaults, regionOfTag, unitSystemFor } from './region';

describe('region', () => {
  it('reads the region from a language tag', () => {
    expect(regionOfTag('de-AT')).toBe('AT');
    expect(regionOfTag('en_US')).toBe('US');
    expect(regionOfTag('zh-Hant-TW')).toBe('TW');
    expect(regionOfTag('de')).toBeNull();
    expect(regionOfTag('es-419')).toBeNull();
  });
  it('takes the first tag with a region, else the app language', () => {
    expect(detectRegion(['de', 'pl-PL'], 'ru')).toBe('PL');
    expect(detectRegion(['fr'], 'fr')).toBe('FR');
    expect(detectRegion([], 'uk')).toBe('UA');
    expect(detectRegion([], 'xx')).toBe('US');
  });
  it('gives the country its currency', () => {
    expect(currencyFor('RU')).toBe('RUB');
    expect(currencyFor('at')).toBe('EUR');
    expect(currencyFor('PL')).toBe('PLN');
    expect(currencyFor('TR')).toBe('TRY');
    expect(currencyFor('ZZ')).toBe('USD');
    expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
  });
  it('measures in feet only where people do', () => {
    expect(unitSystemFor('US')).toBe('imperial');
    expect(unitSystemFor('GB')).toBe('metric');
    expect(unitSystemFor('RU')).toBe('metric');
  });
  it('puts it together', () => {
    expect(regionDefaults(['en-US'], 'en')).toEqual({ region: 'US', currency: 'USD', units: 'imperial' });
    expect(regionDefaults(['de-DE'], 'de')).toEqual({ region: 'DE', currency: 'EUR', units: 'metric' });
  });
});
