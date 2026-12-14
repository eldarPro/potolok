import { EstimateItem, EstimateSide, ItemKind, ItemUnit, lineTotal } from './pricing';
import { decimalComma, fmtFixed2, fmtMoneyPrice, fmtPrice } from './format';
import { unitFactor } from './units';

type T = (key: string, vars?: Record<string, string | number>) => string;

/** «м²», «ft²», «шт» — in the master's units (lengths and areas in feet when they measure in feet) */
export const unitLabel = (u: ItemUnit, t: T) => {
  const imp = unitFactor('m') !== 1;
  return u === 'm2' ? t(imp ? 'unit.sqft' : 'unit.sqm') : u === 'm' ? t(imp ? 'unit.ft' : 'unit.m') : u === 'pcs' ? t('unit.pcs') : u;
};

/** the line's quantity in the shown unit; the rate divides by the same factor, the sum stays */
const shownQty = (item: EstimateItem) => item.qty * unitFactor(item.unit);
const shownRate = (item: EstimateItem, rate: number) => rate / unitFactor(item.unit);

export const fmtQty = (item: EstimateItem) =>
  item.unit === 'm2' || item.unit === 'm' ? fmtFixed2(shownQty(item)) : decimalComma(Math.round(item.qty * 100) / 100);

/** the client's or the crew's rate per shown unit */
export const lineRate = (item: EstimateItem, side: EstimateSide) =>
  shownRate(item, side === 'client' ? item.prices.price : item.prices.priceInstall);

/** Estimate section each kind of item is listed under */
export const KIND_SECTION_KEY: Record<ItemKind, string> = {
  fabric: 'sum.materials', profile: 'sum.materials', insert: 'sum.materials', lighting: 'sum.lighting',
  accessory: 'sum.accessories', service: 'sum.services', niche: 'sum.niches',
};

/** Price-list section each kind of item comes from */
export const KIND_CATALOG_KEY: Record<ItemKind, string> = {
  fabric: 'sec.fabric', profile: 'sec.profile', insert: 'sec.inserts', lighting: 'sec.lighting',
  accessory: 'sec.accessories', service: 'sec.services', niche: 'sec.niches',
};

/** Line name — a niche's end caps, cornice and curved work are named after the niche they belong to */
export const itemTitle = (item: EstimateItem, t: T) =>
  item.part === 'cap' ? t('nc.capLine', { title: item.title })
  : item.part === 'cornice' ? t('nc.corniceLine', { title: item.title })
  : item.part === 'curve' ? t('nc.curveLine', { title: item.title })
  : item.title;

/** «520 ₽ × 20.00 м² + 150 ₽ × 2 доп. угл.» */
export const lineCalc = (item: EstimateItem, side: EstimateSide, t: T, currency: string) => {
  const rate = lineRate(item, side);
  const cornerRate = side === 'client' ? item.prices.priceCorner : item.prices.priceInstallCorner;
  let s = `${fmtMoneyPrice(rate, currency)} × ${fmtQty(item)} ${unitLabel(item.unit, t)}`;
  if (item.corners > 0 && cornerRate > 0)
    s += ` + ${fmtMoneyPrice(cornerRate, currency)} × ${item.corners} ${t(item.kind === 'fabric' ? 'sum.extraCorners' : 'sum.cornersShort')}`;
  return s;
};

/** Items grouped under their estimate section, in order; worker side skips items with no install pay */
export const sectionedItems = (items: EstimateItem[], side: EstimateSide) => {
  const out: { key: string; items: EstimateItem[] }[] = [];
  for (const item of items) {
    if (side === 'worker' && lineTotal(item, 'worker') <= 0) continue;
    const key = KIND_SECTION_KEY[item.kind];
    const group = out.find(g => g.key === key);
    if (group) group.items.push(item); else out.push({ key, items: [item] });
  }
  return out;
};

/** «24,5 м²» «+ 2 доп. угл.» — a line's quantity for the screen: no trailing zeros, no rate */
export const lineQty = (item: EstimateItem, side: EstimateSide, t: T) => {
  const cornerRate = side === 'client' ? item.prices.priceCorner : item.prices.priceInstallCorner;
  let s = `${fmtPrice(Math.round(shownQty(item) * 100) / 100)} ${unitLabel(item.unit, t)}`;
  if (item.corners > 0 && cornerRate > 0)
    s += ` + ${item.corners} ${t(item.kind === 'fabric' ? 'sum.extraCorners' : 'sum.cornersShort')}`;
  return s;
};
