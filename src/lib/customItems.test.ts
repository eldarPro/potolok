import { describe, expect, it } from 'vitest';
import { Room } from '../types';
import {
  draftOf, editedAccessory, editedService, newCustomAccessory, newCustomService, offListItems, sameTitle,
} from './customItems';
import { lineTotal, roomItems } from './pricing';
import { workshopItems } from './workshopItems';

const room = (extra: Partial<Room> = {}): Room => ({
  id: 'r', name: 'Зал', points: [], fabricId: null, fabric: null, profileSegments: [], lighting: [],
  selectedAccessories: [], selectedServices: [], selectedNiches: [], areaSqm: 1, perimeterM: 1, visualization: null, ...extra,
});

describe('custom room items', () => {
  it('make a copy of their own that the estimate and the workshop order read', () => {
    const acc = newCustomAccessory({ title: '  Закладная под люстру ', price: 700, priceInstall: 300, unit: 'шт' }, 2);
    const svc = newCustomService({ title: 'Демонтаж старого потолка', price: 1500, priceInstall: 1000, unit: 'м' });
    expect(acc.accessory.title).toBe('Закладная под люстру');
    expect(acc.accessory.id).toBe(acc.accessoryId);
    expect(svc.service).not.toHaveProperty('unit');

    const r = room({ selectedAccessories: [acc], selectedServices: [svc] });
    const items = roomItems(r);
    const a = items.find(i => i.kind === 'accessory')!;
    const s = items.find(i => i.kind === 'service')!;
    expect(lineTotal(a, 'client')).toBe(1400);
    expect(lineTotal(a, 'worker')).toBe(600);
    expect(lineTotal(s, 'client')).toBe(1500);
    expect(workshopItems([r]).map(i => [i.title, i.total])).toEqual([
      ['Закладная под люстру', 2], ['Демонтаж старого потолка', 1],
    ]);
  });

  it('two items typed with the same name stay apart', () => {
    const d = { title: 'Закладная', price: 100, priceInstall: 0, unit: 'шт' };
    expect(newCustomAccessory(d).accessoryId).not.toBe(newCustomAccessory(d).accessoryId);
  });

  it('edits only the typed fields', () => {
    const acc = newCustomAccessory({ title: 'Закладная', price: 100, priceInstall: 50, unit: 'шт' }).accessory;
    const next = editedAccessory(acc, { ...draftOf(acc), price: 120, unit: 'компл' });
    expect(next).toEqual({ ...acc, price: 120, unit: 'компл' });
    const svc = newCustomService({ title: 'Обход', price: 1, priceInstall: 1, unit: 'шт' }).service;
    expect(editedService(svc, { ...draftOf(svc), title: 'Обход трубы' })).toEqual({ ...svc, title: 'Обход трубы' });
  });

  it('finds what the price list lacks', () => {
    const items = [{ accessoryId: 'a' }, { accessoryId: 'b' }];
    expect(offListItems(items, i => i.accessoryId, [{ id: 'a' }])).toEqual([{ accessoryId: 'b' }]);
  });

  it('matches a price-list name loosely, but not the item itself', () => {
    const catalog = [{ id: '1', title: 'Обход  трубы' }, { id: '2', title: 'Ёмкость' }];
    expect(sameTitle(catalog, ' обход трубы')?.id).toBe('1');
    expect(sameTitle(catalog, 'емкость')?.id).toBe('2');
    expect(sameTitle(catalog, 'обход трубы', '1')).toBeUndefined();
    expect(sameTitle(catalog, '  ')).toBeUndefined();
  });
});
