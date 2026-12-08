// Prices typed by the master: spaces and a decimal comma are fine, nothing negative.

import { decimalComma } from './format';

/** «1 500», «12,5», «12.5» → number; blank or junk → 0 */
export function parsePrice(raw: string): number {
  const n = Number(raw.replace(/[\s ₽]/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

/** What the field shows for a stored price: empty for 0, so «0» never passes for a typed value */
export const priceText = (v: number | undefined) => (v ? decimalComma(v) : '');

/** Keeps only what a price may contain while typing: digits and one decimal separator */
export function cleanPriceTyping(raw: string): string {
  const s = raw.replace(/[^\d.,]/g, '').replace('.', ',');
  const i = s.indexOf(',');
  return i < 0 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/,/g, '').slice(0, 2);
}
