import { Room } from '../types';
import { unitFactor } from './units';
import { decimalComma } from './format';
import { insertLengthM } from './fabric';

/**
 * What else the workshop prepares besides the sheet: fixtures (rings, mounts),
 * wall profile and pipe bypasses and the like — the room's lighting, profiles,
 * accessories and services, counted per room straight from the estimate.
 */
export interface WorkshopItem {
  key: string;
  title: string;
  /** 'pcs', 'm', or an accessory's own unit */
  unit: string;
  /** one figure per room, in the order given */
  perRoom: number[];
  total: number;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export function workshopItems(rooms: Room[]): WorkshopItem[] {
  const byKey = new Map<string, WorkshopItem>();
  const add = (key: string, title: string, unit: string, room: number, qty: number) => {
    if (!(qty > 0)) return;
    let it = byKey.get(key);
    if (!it) {
      it = { key, title, unit, perRoom: rooms.map(() => 0), total: 0 };
      byKey.set(key, it);
    }
    it.perRoom[room] = round2(it.perRoom[room] + qty);
    it.total = round2(it.total + qty);
  };
  rooms.forEach((r, i) => {
    for (const l of r.lighting ?? []) {
      if (l.kind === 'path') add(`l:${l.catalogItemId}`, l.catalogItem.title, 'm', i, l.lengthM);
      else add(`l:${l.catalogItemId}`, l.catalogItem.title, 'pcs', i, 1);
    }
    // wall profiles (baguette): running metres per profile, as measured
    for (const s of r.profileSegments ?? []) add(`p:${s.profileId}`, s.profile.title, 'm', i, s.lengthM);
    // the insert strip closing the standard profiles' gap, when the room has one
    if (r.insert) add(`i:${r.insertId ?? r.insert.id}`, r.insert.title, 'm', i, insertLengthM(r));
    for (const a of r.selectedAccessories ?? []) add(`a:${a.accessoryId}`, a.accessory.title, a.accessory.unit || 'pcs', i, a.quantity);
    for (const s of r.selectedServices ?? []) add(`s:${s.serviceId}`, s.service.title, 'pcs', i, s.quantity);
  });
  return [...byKey.values()];
}

/** "8 шт", "4,5 м", "12,5 м²" — lengths and areas in feet for a master in feet */
export function fmtItemQty(v: number, unit: string, t: (k: string) => string): string {
  const k = unitFactor(unit);
  const imp = unitFactor('m') !== 1;
  const u = unit === 'pcs' ? t('unit.pcs')
    : unit === 'm' ? t(imp ? 'unit.ft' : 'unit.m')
    : unit === 'm2' ? t(imp ? 'unit.sqft' : 'unit.sqm') : unit;
  return `${decimalComma(k === 1 ? v : Math.round(v * k * 10) / 10)} ${u}`;
}
