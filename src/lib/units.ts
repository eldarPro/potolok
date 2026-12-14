import { UnitSystem } from './region';
import { fmtDec1, fmtFixed2, parseDecimal } from './format';
import { UNITS_KEY } from './currency';

// Feet and inches for masters who measure in them. Everything is still stored in
// centimetres and metres (prices per metre and per m²); only what is shown and
// typed is converted here.

export const IMPERIAL_STYLE_KEY = 'ceiling_imperial_style';
export const INCH_PRECISION_KEY = 'ceiling_inch_precision';
/** metric sizes on the drawing: 'cm' (default) or 'mm' */
export const METRIC_STYLE_KEY = 'ceiling_metric_style';

export const CM_PER_IN = 2.54;
export const M_PER_FT = 0.3048;
export const SQM_PER_SQFT = M_PER_FT * M_PER_FT;

/** «6′ 6¾″» or inches only «78¾″» */
export type ImperialStyle = 'ftin' | 'in';
/** the smallest fraction of an inch shown: ½, ¼, ⅛ or 1/16 */
export type InchPrecision = 2 | 4 | 8 | 16;
/** «200 см» or «2000 мм» */
export type MetricStyle = 'cm' | 'mm';
export const INCH_PRECISIONS: InchPrecision[] = [2, 4, 8, 16];

export interface UnitPrefs { system: UnitSystem; style: ImperialStyle; precision: InchPrecision; metric?: MetricStyle }
export const METRIC: UnitPrefs = { system: 'metric', style: 'ftin', precision: 8, metric: 'cm' };

const inMm = (prefs: Pick<UnitPrefs, 'system' | 'metric'>) => prefs.system !== 'imperial' && prefs.metric === 'mm';
/** a metric size as a bare number: whole cm, or whole mm */
const metricNum = (cm: number, prefs: Pick<UnitPrefs, 'system' | 'metric'>) => String(Math.round(inMm(prefs) ? cm * 10 : cm));

interface Store { get(k: string): string | null }
const ls: Store = { get: k => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)) };

export function loadUnitPrefs(store: Store = ls): UnitPrefs {
  const p = Number(store.get(INCH_PRECISION_KEY));
  return {
    system: store.get(UNITS_KEY) === 'imperial' ? 'imperial' : 'metric',
    style: store.get(IMPERIAL_STYLE_KEY) === 'in' ? 'in' : 'ftin',
    precision: (INCH_PRECISIONS as number[]).includes(p) ? (p as InchPrecision) : 8,
    metric: store.get(METRIC_STYLE_KEY) === 'mm' ? 'mm' : 'cm',
  };
}

// ── Fractions of an inch ─────────────────────────────────────────────────

/** single-character fractions the pad types; sixteenths have none */
const GLYPH: Record<string, string> = {
  '1/8': '⅛', '1/4': '¼', '3/8': '⅜', '1/2': '½', '5/8': '⅝', '3/4': '¾', '7/8': '⅞',
};
const GLYPH_VALUE: Record<string, number> = Object.fromEntries(
  Object.entries(GLYPH).map(([k, g]) => { const [a, b] = k.split('/').map(Number); return [g, a / b]; }),
);
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUB = '₀₁₂₃₄₅₆₇₈₉';
const digitsIn = (n: number, set: string) => String(n).split('').map(d => set[+d]).join('');

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** «¾», «⁵⁄₁₆»; «3/4» for PDF fonts without these glyphs */
export function fracText(num: number, den: number, ascii = false): string {
  const g = gcd(num, den);
  const n = num / g, d = den / g;
  if (ascii) return `${n}/${d}`;
  return GLYPH[`${n}/${d}`] ?? `${digitsIn(n, SUP)}⁄${digitsIn(d, SUB)}`;
}

/** the fraction keys of the pad for this precision: ⅛…⅞ at most */
export function fractionKeys(precision: InchPrecision): string[] {
  const den = Math.min(precision, 8);
  return Array.from({ length: den - 1 }, (_, i) => fracText(i + 1, den));
}

/** the pad's second row at 1/16: the odd sixteenths ¹⁄₁₆ ³⁄₁₆ … ¹⁵⁄₁₆ (the even ones are in the first row) */
export function sixteenthKeys(precision: InchPrecision): string[] {
  return precision === 16 ? Array.from({ length: 8 }, (_, i) => fracText(2 * i + 1, 16)) : [];
}

export const isFractionGlyph = (ch: string) => ch in GLYPH_VALUE;

/** «⁵⁄₁₆» — a fraction written with super- and subscript digits */
const SUPSUB_FRAC = /[⁰¹²³⁴⁵⁶⁷⁸⁹]+⁄[₀₁₂₃₄₅₆₇₈₉]+$/;
/** a fraction key of the pad: «¾» or «⁵⁄₁₆» */
export const isFractionKey = (key: string) => isFractionGlyph(key) || new RegExp(`^${SUPSUB_FRAC.source}`).test(key);
/** the fraction the text ends with: «¾», «⁵⁄₁₆», or '' */
export function trailingFraction(text: string): string {
  if (isFractionGlyph(text.slice(-1))) return text.slice(-1);
  return SUPSUB_FRAC.exec(text)?.[0] ?? '';
}
/** «⁵⁄₁₆» → « 5/16» so the plain parser reads it */
const plainFractions = (s: string) => s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)⁄([₀₁₂₃₄₅₆₇₈₉]+)/g,
  (_, a: string, b: string) => ` ${[...a].map(c => SUP.indexOf(c)).join('')}/${[...b].map(c => SUB.indexOf(c)).join('')}`);

// ── Centimetres ↔ feet and inches ────────────────────────────────────────

export interface FtIn { neg: boolean; ft: number; inch: number; num: number; den: number }

/** cm → feet, whole inches and a fraction rounded to 1/precision */
export function splitFtIn(cm: number, precision: InchPrecision, style: ImperialStyle = 'ftin'): FtIn {
  const neg = cm < 0;
  const units = Math.round((Math.abs(cm) / CM_PER_IN) * precision);
  const whole = Math.floor(units / precision);
  const num = units % precision;
  const ft = style === 'ftin' ? Math.floor(whole / 12) : 0;
  return { neg, ft, inch: whole - ft * 12, num, den: precision };
}

/** «6′ 6¾″», «0″», «78¾″»; ascii «6' 6 3/4"» for PDFs */
export function fmtFtIn(cm: number, prefs: Pick<UnitPrefs, 'precision' | 'style'>, ascii = false): string {
  const { neg, ft, inch, num, den } = splitFtIn(cm, prefs.precision, prefs.style);
  const [F, I] = ascii ? ["'", '"'] : ['′', '″'];
  const frac = num ? (ascii ? ` ${fracText(num, den, true)}` : fracText(num, den)) : '';
  const inches = `${inch}${frac}${I}`;
  const s = ft ? `${ft}${F} ${inches}` : inches;
  return neg ? `−${s}` : s;
}

/** A bare number on the drawing (set-out marks, gaps): «45» cm, «450» mm, or «1′ 5¾″» for a master in feet */
export function drawCm(cm: number, prefs: UnitPrefs = loadUnitPrefs(), ascii = false): string {
  return prefs.system === 'imperial' ? fmtFtIn(cm, prefs, ascii) : metricNum(cm, prefs);
}

/** what a length field shows before typing: «6′6¾», «78¾» */
export function ftInInput(cm: number, prefs: Pick<UnitPrefs, 'precision' | 'style'>): string {
  const { ft, inch, num, den } = splitFtIn(cm, prefs.precision, prefs.style);
  const frac = num ? fracText(num, den) : '';
  return ft ? `${ft}′${inch || frac ? inch : ''}${frac}` : `${inch}${frac}`;
}

/** «6′6¾», «6'6 3/4"», «78¾», «6′», «¾» → centimetres; null when it isn't a length */
export function parseFtIn(text: string): number | null {
  const s = plainFractions(text.trim().replace(/[″"]$/, '')).trim();
  if (!s) return null;
  const m = /^(?:(\d+)\s*['′]\s*)?(\d+)?\s*(?:([⅛¼⅜½⅝¾⅞])|(\d+)\s*\/\s*(\d+))?$/.exec(s);
  if (!m || (m[1] == null && m[2] == null && m[3] == null && m[4] == null)) return null;
  const ft = m[1] ? +m[1] : 0;
  const inch = m[2] ? +m[2] : 0;
  let frac = 0;
  if (m[3]) frac = GLYPH_VALUE[m[3]];
  else if (m[4]) {
    const d = +m[5];
    if (!d) return null;
    frac = +m[4] / d;
  }
  return (ft * 12 + inch + frac) * CM_PER_IN;
}

// ── Typing a length into a field ─────────────────────────────────────────

/** the field text for a length in cm: «520» (decimals as asked), «5200» mm or «17′0¾» */
export function lengthInput(cm: number, prefs: UnitPrefs, decimals = 0): string {
  if (prefs.system === 'imperial') return ftInInput(cm, prefs);
  if (inMm(prefs)) return metricNum(cm, prefs);
  const k = 10 ** decimals;
  return String(Math.round(cm * k) / k);
}

/** the field text → cm; NaN when it isn't a number */
export function parseLength(text: string, prefs: UnitPrefs): number {
  if (prefs.system === 'imperial') return parseFtIn(text) ?? NaN;
  return inMm(prefs) ? parseDecimal(text) / 10 : parseDecimal(text);
}

/** The pad's key on a length field in feet: digits, «′» after the feet, a fraction last */
export function typeFtIn(cur: string, key: string): string {
  const frac = trailingFraction(cur);
  if (key === 'back') return cur.slice(0, -(frac.length || 1));
  if (isFractionKey(key)) return cur.slice(0, cur.length - frac.length) + key;
  if (frac) return cur; // nothing after the fraction
  if (key === 'ft') return /^\d+$/.test(cur) ? `${cur}′` : cur;
  if (/^\d+$/.test(key)) {
    const [feet, inches = ''] = cur.split('′');
    const part = cur.includes('′') ? inches : feet;
    // inches after the feet stay below 12; inches alone up to 4 digits
    if (cur.includes('′') && (part + key).length > 2) return cur;
    if (!cur.includes('′') && (part + key).length > 4) return cur;
    return (part === '0' ? cur.slice(0, -1) : cur) + key;
  }
  return cur;
}

// ── Showing lengths, areas and prices ────────────────────────────────────

export interface UnitLabels { m: string; sqm: string; cm: string; mm: string; ft: string; sqft: string; linM: string; linFt: string }

export const unitLabels = (t: (k: string) => string): UnitLabels => ({
  m: t('unit.m'), sqm: t('unit.sqm'), cm: t('unit.cm'), mm: t('unit.mm'), ft: t('unit.ft'), sqft: t('unit.sqft'), linM: t('pd.linM'), linFt: t('pd.linFt'),
});

export interface Units {
  prefs: UnitPrefs;
  imperial: boolean;
  /** a drawn length in cm: «520 см» | «5200 мм» | «17′ 0¾″» */
  cm: (cm: number) => string;
  /** a measured length in m (perimeter, a wall): «4,50 м» | «14′ 9¼″» */
  len: (m: number) => string;
  /** a length that is priced: «4,50 м» | «14,8 ft» */
  qty: (m: number) => string;
  /** the same, one decimal: «4,5 м» | «14,8 ft» */
  qty1: (m: number) => string;
  /** «12,50 м²» | «134,5 ft²» */
  area: (sqm: number) => string;
  /** «12,5 м²» | «134,5 ft²» */
  area1: (sqm: number) => string;
  /** «м» | «ft» — after a price per running length */
  lenU: string;
  /** «м²» | «ft²» */
  areaU: string;
  /** «пог. м» | «lin. ft» */
  linU: string;
  /** what a length field is typed in: «см» | «мм» | «ft-in» */
  fieldU: string;
  /** a number of metres in the shown unit */
  lenQty: (m: number) => number;
  areaQty: (sqm: number) => number;
  /** a price per m (per m²) → per shown unit, and back */
  perLen: (perM: number) => number;
  perArea: (perSqm: number) => number;
  fromPerLen: (perUnit: number) => number;
  fromPerArea: (perUnit: number) => number;
  /** a stored unit code ('m', 'm2', 'pcs', a label) → the shown label and the factor for its quantity (prices divide by it) */
  unit: (u: string) => { label: string; k: number };
}

/** How many shown units one stored unit is: 'm' → feet, 'm2' → square feet, 1 otherwise */
export function unitFactor(u: string, prefs: UnitPrefs = loadUnitPrefs()): number {
  if (prefs.system !== 'imperial') return 1;
  return u === 'm' ? 1 / M_PER_FT : u === 'm2' ? 1 / SQM_PER_SQFT : 1;
}

export function makeUnits(prefs: UnitPrefs, l: UnitLabels, ascii = false): Units {
  const imp = prefs.system === 'imperial';
  const lenK = imp ? 1 / M_PER_FT : 1;
  const areaK = imp ? 1 / SQM_PER_SQFT : 1;
  const lenU = imp ? l.ft : l.m;
  const areaU = imp ? l.sqft : l.sqm;
  const mm = inMm(prefs);
  return {
    prefs,
    imperial: imp,
    cm: cm => (imp ? fmtFtIn(cm, prefs, ascii) : `${metricNum(cm, prefs)} ${mm ? l.mm : l.cm}`),
    len: m => (imp ? fmtFtIn(m * 100, prefs, ascii) : `${fmtFixed2(m)} ${l.m}`),
    qty: m => (imp ? `${fmtDec1(m * lenK)} ${lenU}` : `${fmtFixed2(m)} ${l.m}`),
    qty1: m => `${fmtDec1(m * lenK)} ${lenU}`,
    area: s => (imp ? `${fmtDec1(s * areaK)} ${areaU}` : `${fmtFixed2(s)} ${l.sqm}`),
    area1: s => `${fmtDec1(s * areaK)} ${areaU}`,
    lenU,
    areaU,
    linU: imp ? l.linFt : l.linM,
    fieldU: imp ? (prefs.style === 'in' ? '″' : 'ft-in') : mm ? l.mm : l.cm,
    lenQty: m => m * lenK,
    areaQty: s => s * areaK,
    perLen: p => p / lenK,
    perArea: p => p / areaK,
    fromPerLen: p => p * lenK,
    fromPerArea: p => p * areaK,
    unit: u => (u === 'm' ? { label: lenU, k: lenK } : u === 'm2' ? { label: areaU, k: areaK } : { label: u, k: 1 }),
  };
}

/** Outside React (PDFs, estimate lines): the units as saved now; ascii fractions for fonts without ¾ and ′ */
export const unitsNow = (t: (k: string) => string, ascii = false): Units => makeUnits(loadUnitPrefs(), unitLabels(t), ascii);

