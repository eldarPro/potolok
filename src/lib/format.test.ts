import { describe, expect, it } from 'vitest';
import { afterEach, describe as d2 } from 'vitest';
import { currencyName, currencySymbol, decimalComma, fmtDec1, fmtFixed2, fmtMoney, fmtMoneyPrice, fmtNum, fmtPrice, parseDecimal, setFormatLocale } from './format';

// toLocaleString('ru') groups digits with a no-break space
const plain = (s: string) => s.replace(/\s/g, ' ');

describe('money', () => {
  it('rounds to whole roubles with digit groups', () => {
    expect(plain(fmtNum(12500.4))).toBe('12 500');
    expect(plain(fmtMoney(12500.6, 'RUB'))).toBe('12 501 ₽');
    expect(plain(fmtMoney(0, 'RUB'))).toBe('0 ₽');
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
  it('keeps one decimal only when there is one', () => {
    expect(fmtDec1(2)).toBe('2');
    expect(fmtDec1(18.4)).toBe('18,4');
    expect(fmtDec1(17.96)).toBe('18');
    expect(fmtDec1(0)).toBe('0');
    expect(plain(fmtDec1(1250.54))).toBe('1 250,5');
  });
  it('reads a comma or a dot', () => {
    expect(parseDecimal('4,5')).toBe(4.5);
    expect(parseDecimal('4.5')).toBe(4.5);
    expect(parseDecimal('')).toBeNaN();
  });
});

d2('currencies in the app language', () => {
  afterEach(() => setFormatLocale('ru'));

  it('puts the sign where the language does', () => {
    expect(plain(fmtMoney(12500, 'EUR'))).toBe('12 500 €');
    setFormatLocale('de');
    expect(plain(fmtMoney(12500, 'EUR'))).toBe('12.500 €');
    setFormatLocale('en');
    expect(fmtMoney(12500, 'USD')).toBe('$12,500');
    expect(fmtMoney(12500, 'RUB')).toBe('₽12,500');
    setFormatLocale('pl');
    expect(plain(fmtMoney(1500, 'PLN'))).toBe('1500 zł');
  });
  it('keeps cents in a price, none in a whole sum', () => {
    expect(plain(fmtMoneyPrice(12.5, 'EUR'))).toBe('12,5 €');
    expect(plain(fmtMoney(12.5, 'EUR'))).toBe('13 €');
    setFormatLocale('en');
    expect(fmtMoneyPrice(12.5, 'USD')).toBe('$12.5');
  });
  it('gives the sign and the name', () => {
    expect(currencySymbol('RUB')).toBe('₽');
    expect(currencySymbol('TRY')).toBe('₺');
    expect(currencyName('EUR')).toBe('евро');
  });
  it('writes the decimal mark of the language', () => {
    setFormatLocale('en');
    expect(decimalComma(4.5)).toBe('4.5');
    expect(fmtDec1(18.4)).toBe('18.4');
  });
});

d2('numbers in the app language', () => {
  afterEach(() => setFormatLocale('ru'));

  it('groups and marks decimals the English way', () => {
    setFormatLocale('en');
    expect(fmtNum(12500.4)).toBe('12,500');
    expect(fmtPrice(1250.5)).toBe('1,250.5');
    expect(fmtDec1(18.4)).toBe('18.4');
    expect(decimalComma(4.5)).toBe('4.5');
    expect(fmtFixed2(4.5)).toBe('4.50');
  });
  it('uses the German marks', () => {
    setFormatLocale('de');
    expect(fmtPrice(1250.5)).toBe('1.250,5');
    expect(decimalComma(4.5)).toBe('4,5');
  });
});
