import { describe, expect, it } from 'vitest';
import { decimalComma, fmtFixed2, fmtNum, fmtPrice, fmtRub, parseDecimal } from './format';

// toLocaleString('ru') groups digits with a no-break space
const plain = (s: string) => s.replace(/\s/g, ' ');

describe('money', () => {
  it('rounds to whole roubles with digit groups', () => {
    expect(plain(fmtNum(12500.4))).toBe('12 500');
    expect(plain(fmtRub(12500.6))).toBe('12 501 ₽');
    expect(fmtRub(0)).toBe('0 ₽');
  });
  it('keeps up to two kopeck digits in a price', () => {
    expect(plain(fmtPrice(1250.5))).toBe('1 250,5');
    expect(fmtPrice(99.999)).toBe('100');
    expect(fmtPrice(300)).toBe('300');
  });
});

describe('decimals', () => {
  it('writes a decimal comma', () => {
    expect(decimalComma(4.5)).toBe('4,5');
    expect(decimalComma('7')).toBe('7');
    expect(fmtFixed2(4.5)).toBe('4,50');
    expect(fmtFixed2(16)).toBe('16,00');
  });
  it('reads a comma or a dot', () => {
    expect(parseDecimal('4,5')).toBe(4.5);
    expect(parseDecimal('4.5')).toBe(4.5);
    expect(parseDecimal('')).toBeNaN();
  });
});
