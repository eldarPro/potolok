// Numbers as the master reads and types them: «1 250 ₽», «4,5 м».
// One place for the locale, so formatting can follow the app language later.

const LOCALE = 'ru';

/** «12 500» — whole number with digit groups */
export const fmtNum = (v: number) => Math.round(v).toLocaleString(LOCALE);

/** «12 500 ₽» — whole roubles */
export const fmtRub = (v: number) => `${fmtNum(v)} ₽`;

/** «1 250,5» — a price as typed, kopecks kept (up to 2 digits) */
export const fmtPrice = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: 2 });

/** «2», «18,4», «1 250,5» — up to one decimal, no trailing «,0» (areas, running metres) */
export const fmtDec1 = (v: number) => v.toLocaleString(LOCALE, { maximumFractionDigits: 1 });

/** «4,5» — a decimal comma, digits as they are */
export const decimalComma = (v: number | string) => String(v).replace('.', ',');

/** «4,50» — two decimals with a comma */
export const fmtFixed2 = (v: number) => decimalComma(v.toFixed(2));

/** «4,5» or «4.5» → 4.5; NaN when it isn't a number */
export const parseDecimal = (s: string) => parseFloat(s.replace(',', '.'));
