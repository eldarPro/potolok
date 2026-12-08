import { Accessory, AdditionalService, RoomAccessoryItem, RoomServiceItem } from '../types';
import { uuid } from './uuid';

// A room's accessory or service doesn't have to come from the price list: the master can
// type one in on the spot. The room keeps its own copy of every item anyway, so such an
// item is just a copy whose id the price list doesn't know — the estimate, the crew's sheet
// and the workshop order read the copy and need nothing else. Saving it to the price list
// later keeps that same id, which turns it into an ordinary price-list item.

export const ACCESSORY_UNITS = ['шт', 'м', 'м²', 'компл'];

/** What the master types for an item of their own */
export interface CustomDraft { title: string; price: number; priceInstall: number; unit: string }

export const emptyDraft = (): CustomDraft => ({ title: '', price: 0, priceInstall: 0, unit: ACCESSORY_UNITS[0] });

export const newCustomAccessory = (d: CustomDraft, quantity = 1): RoomAccessoryItem => {
  const id = uuid();
  return { id: uuid(), accessoryId: id, accessory: { id, ...cleanDraft(d), description: '' }, quantity };
};

export const newCustomService = (d: CustomDraft, quantity = 1): RoomServiceItem => {
  const id = uuid();
  const { unit: _unit, ...rest } = cleanDraft(d);
  return { id: uuid(), serviceId: id, service: { id, ...rest, description: '' }, quantity };
};

/** The copy with the typed fields replaced — a service has no unit */
export const editedAccessory = (a: Accessory, d: CustomDraft): Accessory => ({ ...a, ...cleanDraft(d) });
export const editedService = (s: AdditionalService, d: CustomDraft): AdditionalService => {
  const { unit: _unit, ...rest } = cleanDraft(d);
  return { ...s, ...rest };
};

export const draftOf = (item: { title: string; price: number; priceInstall: number; unit?: string }): CustomDraft =>
  ({ title: item.title, price: item.price, priceInstall: item.priceInstall, unit: item.unit || ACCESSORY_UNITS[0] });

const cleanDraft = (d: CustomDraft): CustomDraft => ({
  title: d.title.trim(),
  price: Math.max(0, d.price),
  priceInstall: Math.max(0, d.priceInstall),
  unit: d.unit || ACCESSORY_UNITS[0],
});

/** A room's items the price list doesn't have: typed in on the spot, or since deleted from it */
export const offListItems = <T>(items: T[], idOf: (item: T) => string, catalog: { id: string }[]): T[] => {
  const known = new Set(catalog.map(c => c.id));
  return items.filter(i => !known.has(idOf(i)));
};

const norm = (s: string) => s.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');

/** A price-list item of the same name — taken instead of typing a duplicate */
export const sameTitle = <T extends { id: string; title: string }>(catalog: T[], title: string, exceptId?: string): T | undefined => {
  const n = norm(title);
  return n ? catalog.find(c => c.id !== exceptId && norm(c.title) === n) : undefined;
};
