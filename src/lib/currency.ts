import { Project } from '../types';
import { RegionDefaults, UnitSystem, regionDefaults } from './region';

// The master's currency (account-wide, synced in the settings document) and the
// unit system picked from the region. Each project keeps the currency it was
// priced in, so changing it later never relabels old estimates.

export const CURRENCY_KEY = 'ceiling_currency';
export const UNITS_KEY = 'ceiling_units';

/** Phones that had data before currencies existed priced everything in roubles */
export const LEGACY_KEYS = ['ceiling_projects', 'ceiling_seeded', 'ceiling_fabrics'];
const LEGACY: RegionDefaults = { region: 'RU', currency: 'RUB', units: 'metric' };

interface Store { get(k: string): string | null; set(k: string, v: string): void }
const ls: Store = { get: k => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };

/** Whether the phone had data before languages and currencies were picked from the region */
export const hasLegacyData = (store: Store = ls) => LEGACY_KEYS.some(k => store.get(k) !== null);

export const phoneTags = (): readonly string[] =>
  typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];

/** Fills in the currency and units on the first launch: from the phone's region, roubles for older data */
export function ensureRegionDefaults(appLang: string, store: Store = ls, tags: readonly string[] = phoneTags()): void {
  if (store.get(CURRENCY_KEY) && store.get(UNITS_KEY)) return;
  const d = hasLegacyData(store) ? LEGACY : regionDefaults(tags, appLang);
  if (!store.get(CURRENCY_KEY)) store.set(CURRENCY_KEY, d.currency);
  if (!store.get(UNITS_KEY)) store.set(UNITS_KEY, d.units);
}

const validCurrency = (c: string | null): c is string => !!c && /^[A-Z]{3}$/.test(c);

export function loadCurrency(store: Store = ls): string {
  const c = store.get(CURRENCY_KEY);
  return validCurrency(c) ? c : 'RUB';
}

export function loadUnits(store: Store = ls): UnitSystem {
  return store.get(UNITS_KEY) === 'imperial' ? 'imperial' : 'metric';
}

/** The currency the project is priced in; older projects — the master's */
export const projectCurrency = (p: Pick<Project, 'currency'> | null | undefined, master = loadCurrency()): string =>
  validCurrency(p?.currency ?? null) ? p!.currency! : master;

/** Sums kept apart by currency, in the order they first appear: [['RUB', 12500], ['EUR', 300]] */
export function sumByCurrency<T>(items: readonly T[], currencyOf: (x: T) => string, value: (x: T) => number): [string, number][] {
  const sums = new Map<string, number>();
  for (const x of items) {
    const c = currencyOf(x);
    sums.set(c, (sums.get(c) ?? 0) + value(x));
  }
  return [...sums];
}
