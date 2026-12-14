// The sample price list is written in roubles. For a master in another currency
// it is scaled to that market's price level (not the exchange rate: ceilings cost
// several times more in Berlin than in Kazan) and rounded the way prices are.
// They are samples to edit; a currency without a known level gets none.

/** What 100 roubles of a ceiling job roughly costs there */
const LEVEL: Record<string, number> = {
  RUB: 100, BYN: 4, KZT: 600, UAH: 60, MDL: 8, GEL: 1.5, AMD: 250, AZN: 1, UZS: 7000,
  PLN: 20, CZK: 120, HUF: 2000, RON: 25, BGN: 10, RSD: 600,
  EUR: 5, CHF: 6, GBP: 4.5, NOK: 60, SEK: 60, DKK: 40,
  TRY: 100, ILS: 20, AED: 20, SAR: 20,
  USD: 6, CAD: 8, AUD: 9, NZD: 10, MXN: 100, BRL: 30,
};

const nice = (v: number) => {
  const step = v < 10 ? 0.5 : v < 100 ? 1 : v < 1000 ? 10 : v < 10000 ? 50 : 500;
  return Math.max(step, Math.round(v / step) * step);
};

/** A sample price in roubles → the same in the master's currency; 0 where the level is unknown */
export function samplePrice(rub: number, currency: string): number {
  const level = LEVEL[currency];
  if (!level || rub <= 0) return 0;
  return currency === 'RUB' ? rub : nice((rub * level) / 100);
}

/** Every price field of a sample item scaled at once */
export function scaleSample<T extends object>(item: T, currency: string): T {
  const out = { ...item } as Record<string, unknown>;
  for (const [k, v] of Object.entries(item as Record<string, unknown>)) if (/^price/.test(k) && typeof v === 'number') out[k] = samplePrice(v, currency);
  return out as T;
}
