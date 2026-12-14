// Country → the master's defaults: the currency of estimates and the unit system.
// Picked once on the first launch from the phone's region; the master can change the currency.

export type UnitSystem = 'metric' | 'imperial';

const EURO = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'EE', 'FI', 'FR', 'DE', 'GR', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'SK', 'SI', 'ES',
  'AD', 'MC', 'SM', 'VA', 'ME', 'XK',
];

const BY_REGION: Record<string, string> = {
  ...Object.fromEntries(EURO.map(r => [r, 'EUR'])),
  RU: 'RUB', BY: 'BYN', UA: 'UAH', KZ: 'KZT', UZ: 'UZS', KG: 'KGS', TJ: 'TJS', TM: 'TMT', AM: 'AMD', AZ: 'AZN', GE: 'GEL', MD: 'MDL',
  PL: 'PLN', CZ: 'CZK', HU: 'HUF', RO: 'RON', RS: 'RSD', BA: 'BAM', MK: 'MKD', AL: 'ALL',
  GB: 'GBP', CH: 'CHF', LI: 'CHF', NO: 'NOK', SE: 'SEK', DK: 'DKK', IS: 'ISK', TR: 'TRY', IL: 'ILS',
  US: 'USD', CA: 'CAD', MX: 'MXN', BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', EC: 'USD', PA: 'USD', SV: 'USD',
  AE: 'AED', SA: 'SAR', QA: 'QAR', KW: 'KWD', BH: 'BHD', OM: 'OMR', EG: 'EGP', MA: 'MAD', TN: 'TND', DZ: 'DZD',
  IN: 'INR', PK: 'PKR', CN: 'CNY', HK: 'HKD', TW: 'TWD', JP: 'JPY', KR: 'KRW', MN: 'MNT', TH: 'THB', VN: 'VND',
  ID: 'IDR', MY: 'MYR', SG: 'SGD', PH: 'PHP', AU: 'AUD', NZ: 'NZD', ZA: 'ZAR', NG: 'NGN', KE: 'KES',
};

/** Where the app's language is the only hint: its main country */
const LANG_REGION: Record<string, string> = { ru: 'RU', uk: 'UA', pl: 'PL', de: 'DE', fr: 'FR', es: 'ES', tr: 'TR', en: 'US' };

/** Countries that measure rooms in feet and inches */
const IMPERIAL = ['US', 'LR', 'MM'];

/** Currencies the master can pick: every country's above, once */
export const CURRENCIES: string[] = [...new Set(Object.values(BY_REGION))];

export const currencyFor = (region: string): string => BY_REGION[region.toUpperCase()] ?? 'USD';

export const unitSystemFor = (region: string): UnitSystem => (IMPERIAL.includes(region.toUpperCase()) ? 'imperial' : 'metric');

/** «de-AT» → «AT»; a bare language («de») has no region */
export function regionOfTag(tag: string): string | null {
  const m = /^[a-z]{2,3}(?:[-_][A-Za-z]{4})?[-_]([A-Za-z]{2}|\d{3})\b/.exec(tag.trim());
  return m && /^[A-Za-z]{2}$/.test(m[1]) ? m[1].toUpperCase() : null;
}

/** The phone's region from its language tags (navigator.languages), else the app language's main country */
export function detectRegion(tags: readonly string[], appLang: string): string {
  for (const tag of tags) {
    const r = regionOfTag(tag);
    if (r) return r;
  }
  return LANG_REGION[appLang] ?? 'US';
}

export interface RegionDefaults { region: string; currency: string; units: UnitSystem }

export function regionDefaults(tags: readonly string[], appLang: string): RegionDefaults {
  const region = detectRegion(tags, appLang);
  return { region, currency: currencyFor(region), units: unitSystemFor(region) };
}
