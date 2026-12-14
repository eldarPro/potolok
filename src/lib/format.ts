// Numbers as the master reads them: «1 250 ₽», «4,5 м» — in the app language's way.
// The language is set by LanguageProvider; 'ru' until then (and in tests).

let LOCALE = 'ru';

/** Called when the app language changes */
export const setFormatLocale = (lang: string) => { LOCALE = lang; };

const cache = new Map<string, Intl.NumberFormat>();
const nf = (key: string, make: () => Intl.NumberFormat) => {
  const k = `${LOCALE}|${key}`;
  let f = cache.get(k);
  if (!f) cache.set(k, f = make());
  return f;
};

/** «12 500» — whole number with digit groups */
export const fmtNum = (v: number) => Math.round(v).toLocaleString(LOCALE);

/** «1 250,5» — a price as typed, cents kept (up to 2 digits) */
export const fmtPrice = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: 2 });

/** «2», «18,4», «1 250,5» — up to one decimal, no trailing «,0» (areas, running metres) */
export const fmtDec1 = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 });

const money = (currency: string, maxDigits: number) => nf(`${currency}|${maxDigits}`, () => {
  const opts: Intl.NumberFormatOptions = { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: maxDigits };
  try { return new Intl.NumberFormat(LOCALE, { ...opts, currencyDisplay: 'narrowSymbol' }); }
  catch { return new Intl.NumberFormat(LOCALE, opts); } // engines without narrowSymbol
});

/** «12 500 ₽», «12.500 €», «$12,500» — a whole sum */
export const fmtMoney = (v: number, currency: string) => money(currency, 0).format(Math.round(v) || 0);

/** «1 250,5 ₽» — a price, cents kept (up to 2 digits) */
export const fmtMoneyPrice = (v: number, currency: string) => money(currency, 2).format(v || 0);

/** «₽», «€», «zł» — the sign the app language writes for the currency */
export const currencySymbol = (currency: string) =>
  money(currency, 0).formatToParts(0).find(p => p.type === 'currency')?.value ?? currency;

/** «Российский рубль» — the currency's name in the app language */
export function currencyName(currency: string): string {
  try { return new Intl.DisplayNames([LOCALE], { type: 'currency' }).of(currency) ?? currency; }
  catch { return currency; }
}

const decimalSep = () => nf('dec', () => new Intl.NumberFormat(LOCALE)).formatToParts(1.5).find(p => p.type === 'decimal')?.value ?? ',';

/** «4,5» («4.5» in English) — the language's decimal mark, digits as they are */
export const decimalComma = (v: number | string) => String(v).replace('.', decimalSep());

/** «4,50» — two decimals */
export const fmtFixed2 = (v: number) => decimalComma(v.toFixed(2));

/** «4,5» or «4.5» → 4.5; NaN when it isn't a number */
export const parseDecimal = (s: string) => parseFloat(s.replace(',', '.'));
