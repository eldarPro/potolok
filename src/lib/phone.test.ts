import { describe, expect, it } from 'vitest';
import { COUNTRIES } from './countries';
import {
  applyMask, countryByIso, defaultCountryIso, formatE164, isValidLocal, parsePhone, phoneFieldInput, toE164,
} from './phone';

const RU = countryByIso('RU');
const DE = countryByIso('DE');

describe('countries', () => {
  it('have unique ISO codes, digit-only calling codes and masks', () => {
    expect(new Set(COUNTRIES.map(c => c.iso)).size).toBe(COUNTRIES.length);
    for (const c of COUNTRIES) {
      expect(c.code).toMatch(/^\d+$/);
      expect(c.masks.length).toBeGreaterThan(0);
    }
  });

  it('Kazakhstan is +7 with a 10-digit number', () => {
    expect(countryByIso('KZ').code).toBe('7');
    expect(isValidLocal('7012345678', countryByIso('KZ'))).toBe(true);
  });
});

describe('mask', () => {
  it('lays digits into the mask as far as they go', () => {
    expect(applyMask('', RU)).toBe('');
    expect(applyMask('912', RU)).toBe('(912');
    expect(applyMask('9123', RU)).toBe('(912)3');
    expect(applyMask('9123456789', RU)).toBe('(912)345-67-89');
  });

  it('picks the mask by length when a country has several', () => {
    expect(isValidLocal('3012345', DE)).toBe(false);
    expect(isValidLocal('3012345678', DE)).toBe(true);
    expect(isValidLocal('30123456789', DE)).toBe(true);
    expect(applyMask('3012345678', DE)).toBe('(30) 1234-5678');
  });

  it('validates the length', () => {
    expect(isValidLocal('9123456789', RU)).toBe(true);
    expect(isValidLocal('912345678', RU)).toBe(false);
  });
});

describe('parse', () => {
  it('finds the country by the longest code', () => {
    const p = parsePhone('+380501234567');
    expect([p.country.iso, p.local]).toEqual(['UA', '501234567']);
    expect(parsePhone('+998901234567').country.iso).toBe('UZ');
  });

  it('+7 is Russia, +7 7xx is Kazakhstan, a leading 8 means +7', () => {
    expect(parsePhone('+79123456789').country.iso).toBe('RU');
    expect(parsePhone('+77012345678').country.iso).toBe('KZ');
    expect(parsePhone('89123456789').local).toBe('9123456789');
  });

  it('shared codes go to the preferred country, else the main one', () => {
    expect(parsePhone('+12025550123').country.iso).toBe('US');
    expect(parsePhone('+12025550123', 'CA').country.iso).toBe('CA');
    expect(parsePhone('+447911123456').country.iso).toBe('GB');
  });

  it('formats a stored number', () => {
    expect(formatE164('+79123456789')).toBe('+7 (912)345-67-89');
    expect(toE164(RU, '9123456789')).toBe('+79123456789');
  });
});

describe('field input', () => {
  it('takes local digits up to the mask length', () => {
    expect(phoneFieldInput(RU, '(912)345')).toEqual({ country: RU, local: '912345' });
    expect(phoneFieldInput(RU, '91234567890000').local).toBe('9123456789');
  });

  it('drops the code from a pasted full number, Russian 8 included', () => {
    expect(phoneFieldInput(RU, '79123456789').local).toBe('9123456789');
    expect(phoneFieldInput(RU, '8 912 345-67-89').local).toBe('9123456789');
  });

  it('a number with «+» switches the country', () => {
    const r = phoneFieldInput(RU, '+48 512 345 678');
    expect([r.country.iso, r.local]).toEqual(['PL', '512345678']);
  });
});

describe('default country', () => {
  it('comes from the device region, else from the app language', () => {
    expect(defaultCountryIso(['de-AT', 'de'], 'de')).toBe('AT');
    expect(defaultCountryIso(['ru'], 'ru')).toBe('RU');
    expect(defaultCountryIso(['tr'], 'tr')).toBe('TR');
    expect(defaultCountryIso([], 'xx')).toBe('RU');
  });
});
