import { describe, expect, it } from 'vitest';
import { cleanPriceTyping, parsePrice, priceText } from './priceInput';

describe('parsePrice', () => {
  it('reads what masters type', () => {
    expect(parsePrice('1500')).toBe(1500);
    expect(parsePrice('1 500')).toBe(1500);
    expect(parsePrice('12,5')).toBe(12.5);
    expect(parsePrice('12.5')).toBe(12.5);
    expect(parsePrice('99,999')).toBe(100);
  });
  it('blank, junk and negatives are zero', () => {
    expect(parsePrice('')).toBe(0);
    expect(parsePrice('abc')).toBe(0);
    expect(parsePrice('-5')).toBe(0);
  });
  it('drops a currency sign', () => {
    expect(parsePrice('12,5 €')).toBe(12.5);
    expect(parsePrice('$1500')).toBe(1500);
  });
});

describe('priceText', () => {
  it('shows nothing for zero and a comma for decimals', () => {
    expect(priceText(0)).toBe('');
    expect(priceText(undefined)).toBe('');
    expect(priceText(1500)).toBe('1500');
    expect(priceText(12.5)).toBe('12,5');
  });
});

describe('cleanPriceTyping', () => {
  it('keeps digits and one separator with two decimals', () => {
    expect(cleanPriceTyping('12.')).toBe('12,');
    expect(cleanPriceTyping('12,345')).toBe('12,34');
    expect(cleanPriceTyping('1,2,3')).toBe('1,23');
    expect(cleanPriceTyping('1 500 ₽')).toBe('1500');
  });
});
