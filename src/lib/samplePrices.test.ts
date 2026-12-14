import { describe, expect, it } from 'vitest';
import { samplePrice, scaleSample } from './samplePrices';

describe('sample prices', () => {
  it('keeps roubles as they are', () => {
    expect(samplePrice(500, 'RUB')).toBe(500);
  });
  it('scales to the market and rounds like a price', () => {
    expect(samplePrice(500, 'EUR')).toBe(25);
    expect(samplePrice(150, 'EUR')).toBe(7.5);
    expect(samplePrice(500, 'PLN')).toBe(100);
    expect(samplePrice(2800, 'KZT')).toBe(17000);
    expect(samplePrice(40, 'EUR')).toBe(2);
  });
  it('never makes a priced sample free, leaves unknown markets empty', () => {
    expect(samplePrice(10, 'EUR')).toBe(0.5);
    expect(samplePrice(500, 'JPY')).toBe(0);
  });
  it('scales every price field and nothing else', () => {
    expect(scaleSample({ title: 'x', price: 500, priceInstall: 200, color: '#fff', qty: 3 }, 'EUR'))
      .toEqual({ title: 'x', price: 25, priceInstall: 10, color: '#fff', qty: 3 });
  });
});
