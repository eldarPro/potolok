import { afterEach, describe, expect, it } from 'vitest';
import {
  CM_PER_IN, INCH_PRECISION_KEY, IMPERIAL_STYLE_KEY, METRIC_STYLE_KEY, UnitPrefs, drawCm, fmtFtIn, fractionKeys, ftInInput, lengthInput, loadUnitPrefs,
  makeUnits, parseFtIn, parseLength, sixteenthKeys, splitFtIn, typeFtIn, unitFactor,
} from './units';
import { UNITS_KEY } from './currency';
import { setFormatLocale } from './format';

const IMP: UnitPrefs = { system: 'imperial', style: 'ftin', precision: 8 };
const MET: UnitPrefs = { system: 'metric', style: 'ftin', precision: 8 };
const inch = (n: number) => n * CM_PER_IN;
const MM: UnitPrefs = { ...MET, metric: 'mm' };
const labels = { m: 'м', sqm: 'м²', cm: 'см', mm: 'мм', ft: 'ft', sqft: 'ft²', linM: 'пог. м', linFt: 'lin. ft' };

describe('feet and inches', () => {
  it('splits and rounds to the precision', () => {
    expect(splitFtIn(inch(78.75), 8)).toEqual({ neg: false, ft: 6, inch: 6, num: 6, den: 8 });
    expect(splitFtIn(200, 8)).toEqual({ neg: false, ft: 6, inch: 6, num: 6, den: 8 }); // 78.74″
    expect(splitFtIn(inch(11.97), 8)).toEqual({ neg: false, ft: 1, inch: 0, num: 0, den: 8 }); // rounds up into a foot
  });
  it('formats like a tape measure', () => {
    expect(fmtFtIn(200, IMP)).toBe('6′ 6¾″');
    expect(fmtFtIn(inch(72), IMP)).toBe('6′ 0″');
    expect(fmtFtIn(inch(5.5), IMP)).toBe('5½″');
    expect(fmtFtIn(200, { ...IMP, style: 'in' })).toBe('78¾″');
    expect(fmtFtIn(inch(5 + 5 / 16), { ...IMP, precision: 16 })).toBe('5⁵⁄₁₆″');
    expect(fmtFtIn(inch(5 + 4 / 16), { ...IMP, precision: 16 })).toBe('5¼″');
    expect(fmtFtIn(200, { ...IMP, precision: 2 })).toBe('6′ 6½″'); // 78.74″
  });
  it('ascii for PDF fonts', () => {
    expect(fmtFtIn(200, IMP, true)).toBe('6\' 6 3/4"');
  });
  it('parses what a master types', () => {
    expect(parseFtIn('6′6¾')).toBeCloseTo(inch(78.75));
    expect(parseFtIn('6\'6 3/4"')).toBeCloseTo(inch(78.75));
    expect(parseFtIn('6′')).toBeCloseTo(inch(72));
    expect(parseFtIn('78¾')).toBeCloseTo(inch(78.75));
    expect(parseFtIn('¾')).toBeCloseTo(inch(0.75));
    expect(parseFtIn('')).toBeNull();
    expect(parseFtIn('6′′')).toBeNull();
    expect(parseFtIn('abc')).toBeNull();
  });
  it('field text round-trips', () => {
    expect(ftInInput(200, IMP)).toBe('6′6¾');
    expect(ftInInput(inch(72), IMP)).toBe('6′');
    expect(ftInInput(200, { ...IMP, style: 'in' })).toBe('78¾');
    expect(parseFtIn(ftInInput(523, IMP))! / CM_PER_IN).toBeCloseTo(Math.round((523 / CM_PER_IN) * 8) / 8);
  });
  it('fraction keys follow the precision', () => {
    expect(fractionKeys(2)).toEqual(['½']);
    expect(fractionKeys(4)).toEqual(['¼', '½', '¾']);
    expect(fractionKeys(8)).toEqual(['⅛', '¼', '⅜', '½', '⅝', '¾', '⅞']);
    expect(fractionKeys(16)).toHaveLength(7);
    expect(sixteenthKeys(8)).toEqual([]);
    expect(sixteenthKeys(16)).toEqual(['¹⁄₁₆', '³⁄₁₆', '⁵⁄₁₆', '⁷⁄₁₆', '⁹⁄₁₆', '¹¹⁄₁₆', '¹³⁄₁₆', '¹⁵⁄₁₆']);
  });
  it('sixteenths are typed and read back', () => {
    const P16: UnitPrefs = { ...IMP, precision: 16 };
    const cm = inch(78 + 5 / 16);
    expect(ftInInput(cm, P16)).toBe('6′6⁵⁄₁₆');
    expect(parseFtIn('6′6⁵⁄₁₆')! / CM_PER_IN).toBeCloseTo(78 + 5 / 16);
    expect(parseFtIn('⁵⁄₁₆')! / CM_PER_IN).toBeCloseTo(5 / 16);
    expect(parseLength(lengthInput(cm, P16), P16)).toBeCloseTo(cm);
  });
});

describe('typing feet on the pad', () => {
  const typeAll = (keys: string[]) => keys.reduce(typeFtIn, '');
  it('digits, the foot mark, a fraction', () => {
    expect(typeAll(['6', 'ft', '6', '¾'])).toBe('6′6¾');
  });
  it('a fraction replaces the previous one and ends the number', () => {
    expect(typeAll(['6', '½', '¾'])).toBe('6¾');
    expect(typeAll(['6', '¾', '1'])).toBe('6¾');
  });
  it('one foot mark, inches after it two digits at most', () => {
    expect(typeAll(['6', 'ft', 'ft'])).toBe('6′');
    expect(typeAll(['6', 'ft', '1', '1', '1'])).toBe('6′11');
    expect(typeAll(['ft'])).toBe('');
  });
  it('backspace', () => {
    expect(typeFtIn('6′6¾', 'back')).toBe('6′6');
    expect(typeFtIn('6′6⁵⁄₁₆', 'back')).toBe('6′6');
  });
  it('sixteenths replace a fraction and end the number', () => {
    expect(typeAll(['6', 'ft', '6', '¾', '⁵⁄₁₆'])).toBe('6′6⁵⁄₁₆');
    expect(typeAll(['6', '⁵⁄₁₆', '1'])).toBe('6⁵⁄₁₆');
  });
});

describe('length fields', () => {
  it('metric stays in centimetres', () => {
    expect(lengthInput(523.4, MET)).toBe('523');
    expect(lengthInput(523.44, MET, 1)).toBe('523.4');
    expect(parseLength('523,4', MET)).toBeCloseTo(523.4);
  });
  it('millimetres: typed and shown in mm, stored in cm', () => {
    expect(lengthInput(523.44, MM)).toBe('5234');
    expect(lengthInput(523.44, MM, 1)).toBe('5234');
    expect(parseLength('5234', MM)).toBeCloseTo(523.4);
    expect(drawCm(45, MM)).toBe('450');
    expect(drawCm(45.06, MET)).toBe('45');
  });
  it('imperial types feet and inches', () => {
    expect(lengthInput(200, IMP)).toBe('6′6¾');
    expect(parseLength('6′6¾', IMP)).toBeCloseTo(inch(78.75));
    expect(parseLength('6′′', IMP)).toBeNaN();
  });
});

describe('shown units', () => {
  afterEach(() => setFormatLocale('ru'));
  it('metric shows what it showed before', () => {
    const u = makeUnits(MET, labels);
    expect(u.cm(520.4)).toBe('520 см');
    expect(u.len(4.5)).toBe('4,50 м');
    expect(u.area(12.5)).toBe('12,50 м²');
    expect(u.qty1(4.56)).toBe('4,6 м');
    expect(u.perLen(1000)).toBe(1000);
    expect(u.unit('m2')).toEqual({ label: 'м²', k: 1 });
  });
  it('millimetres change only the drawn sizes', () => {
    const u = makeUnits(MM, labels);
    expect(u.cm(520.44)).toBe('5204 мм');
    expect(u.fieldU).toBe('мм');
    expect(u.len(4.5)).toBe('4,50 м');
    expect(u.area(12.5)).toBe('12,50 м²');
  });
  it('imperial: feet and inches, ft², prices per foot', () => {
    setFormatLocale('en');
    const u = makeUnits(IMP, labels);
    expect(u.cm(200)).toBe('6′ 6¾″');
    expect(u.len(6)).toBe('19′ 8¼″');
    expect(u.area(2)).toBe('21.5 ft²');
    expect(u.qty(10)).toBe('32.8 ft');
    expect(u.perLen(10)).toBeCloseTo(3.048);
    expect(u.fromPerLen(u.perLen(12.34))).toBeCloseTo(12.34);
    expect(u.perArea(100)).toBeCloseTo(9.290304);
    // quantity × price stays the same sum
    expect(u.lenQty(7) * u.perLen(25)).toBeCloseTo(7 * 25);
    expect(u.areaQty(7) * u.perArea(25)).toBeCloseTo(7 * 25);
    expect(u.unit('pcs')).toEqual({ label: 'pcs', k: 1 });
  });
});

describe('settings', () => {
  const store = (m: Record<string, string>) => ({ get: (k: string) => m[k] ?? null });
  it('defaults and junk', () => {
    expect(loadUnitPrefs(store({}))).toEqual({ system: 'metric', style: 'ftin', precision: 8, metric: 'cm' });
    expect(loadUnitPrefs(store({ [METRIC_STYLE_KEY]: 'mm' })).metric).toBe('mm');
    expect(loadUnitPrefs(store({ [UNITS_KEY]: 'imperial', [IMPERIAL_STYLE_KEY]: 'in', [INCH_PRECISION_KEY]: '16' })))
      .toEqual({ system: 'imperial', style: 'in', precision: 16, metric: 'cm' });
    expect(loadUnitPrefs(store({ [INCH_PRECISION_KEY]: '3' })).precision).toBe(8);
  });
});

describe('estimate units', () => {
  it('a metre and a square metre in feet; pieces stay', () => {
    expect(unitFactor('m', IMP)).toBeCloseTo(3.28084);
    expect(unitFactor('m2', IMP)).toBeCloseTo(10.7639);
    expect(unitFactor('pcs', IMP)).toBe(1);
    expect(unitFactor('m', MET)).toBe(1);
  });
});
