import { describe, expect, it } from 'vitest';
import { LightingCatalogItem, Room } from '../types';
import { fmtItemQty, workshopItems } from './workshopItems';

const light = (id: string, title: string): LightingCatalogItem => ({
  id, title, type: 'spot' as LightingCatalogItem['type'], placement: 'point', unit: 'pcs', symbol: '', price: 0, priceInstall: 0, color: '', description: '',
});
const room = (name: string, extra: Partial<Room> = {}): Room => ({
  id: name, name, points: [], fabricId: null, fabric: null, profileSegments: [], lighting: [],
  selectedAccessories: [], selectedServices: [], selectedNiches: [], areaSqm: 1, perimeterM: 1, visualization: null, ...extra,
});
const spot18 = light('s18', 'Точечный спот 18 Вт');
const spot36 = light('s36', 'Точечный свет 36 Вт');
const led = { ...light('led', 'Светодиодная лента'), placement: 'path' as const, unit: 'meter' as const };
const pipe = { id: 'pipe', title: 'Обход трубы', price: 500, priceInstall: 250, description: '' };

describe('workshopItems', () => {
  it('counts fixtures and services per room with a total', () => {
    const hall = room('Зал', {
      lighting: Array.from({ length: 8 }, (_, i) => ({ id: `p${i}`, kind: 'point' as const, catalogItemId: 's18', catalogItem: spot18, x: 0, y: 0 })),
      selectedServices: [{ id: 'x', serviceId: 'pipe', service: pipe, quantity: 3 }],
    });
    const living = room('Гостиная', {
      lighting: [0, 1, 2].map(i => ({ id: `q${i}`, kind: 'point' as const, catalogItemId: 's36', catalogItem: spot36, x: 0, y: 0 })),
    });
    expect(workshopItems([hall, living]).map(i => [i.title, i.perRoom, i.total, i.unit])).toEqual([
      ['Точечный спот 18 Вт', [8, 0], 8, 'pcs'],
      ['Обход трубы', [3, 0], 3, 'pcs'],
      ['Точечный свет 36 Вт', [0, 3], 3, 'pcs'],
    ]);
  });

  it('sums light lines in metres and skips empty quantities', () => {
    const r = room('Зал', {
      lighting: [
        { id: 'a', kind: 'path', catalogItemId: 'led', catalogItem: led, points: [], lengthM: 2.1 },
        { id: 'b', kind: 'path', catalogItemId: 'led', catalogItem: led, points: [], lengthM: 1.2 },
      ],
      selectedServices: [{ id: 'x', serviceId: 'pipe', service: pipe, quantity: 0 }],
    });
    expect(workshopItems([r])).toEqual([{ key: 'l:led', title: 'Светодиодная лента', unit: 'm', perRoom: [3.3], total: 3.3 }]);
  });

  it('sums wall profile per profile in metres', () => {
    const prof = { id: 'pr', title: 'Багет ПВХ', price: 0, priceCorner: 0, priceInstall: 0, priceInstallCorner: 0, isDefault: false, color: '', description: '' };
    const seg = (edgeIndex: number, lengthM: number) => ({ edgeIndex, profileId: 'pr', profile: prof, lengthM });
    const a = room('Зал', { profileSegments: [seg(0, 4), seg(1, 3.25)] });
    const b = room('Кухня', { profileSegments: [seg(0, 2.5)] });
    expect(workshopItems([a, b])).toEqual([{ key: 'p:pr', title: 'Багет ПВХ', unit: 'm', perRoom: [7.25, 2.5], total: 9.75 }]);
  });

  it('counts the picked insert along standard profiles only, per insert', () => {
    const std = { id: 'st', title: 'Стандартный', price: 0, priceCorner: 0, priceInstall: 0, priceInstallCorner: 0, isDefault: false, color: '', description: '' };
    const shadow = { ...std, id: 'sh', title: 'Теневой' };
    const black = { id: 'ib', title: 'Вставка чёрная', color: '#1c1c1c', price: 40, priceInstall: 20, isDefault: false, description: '' };
    const white = { ...black, id: 'iw', title: 'Вставка белая', color: '#ffffff' };
    const walls = [
      { edgeIndex: 0, profileId: 'st', profile: std, lengthM: 4 },
      { edgeIndex: 1, profileId: 'sh', profile: shadow, lengthM: 3 },
    ];
    const a = room('Зал', { insertId: 'ib', insert: black, profileSegments: walls });
    const b = room('Кухня', { insertId: 'iw', insert: white, profileSegments: [{ ...walls[0], lengthM: 2 }] });
    const c = room('Спальня', { profileSegments: walls }); // insert switched off
    expect(workshopItems([a, b, c]).filter(i => i.key.startsWith('i:')).map(i => [i.title, i.perRoom])).toEqual([
      ['Вставка чёрная', [4, 0, 0]],
      ['Вставка белая', [0, 2, 0]],
    ]);
  });

  it('formats quantities', () => {
    const t = (k: string) => ({ 'unit.pcs': 'шт', 'unit.m': 'м' }[k] ?? k);
    expect(fmtItemQty(8, 'pcs', t)).toBe('8 шт');
    expect(fmtItemQty(3.3, 'm', t)).toBe('3,3 м');
    expect(fmtItemQty(2, 'упак', t)).toBe('2 упак');
  });
});
