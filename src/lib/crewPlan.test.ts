import { describe, it, expect } from 'vitest';
import { CatalogItem, LightingCatalogItem, Room } from '../types';
import { anchorsFor, crewPlan } from './crewPlan';
import { cmToPx } from './roomEdit';

const prof = (title: string, p: Partial<CatalogItem> = {}): CatalogItem => ({
  id: title, title, price: 0, priceCorner: 0, priceInstall: 0, priceInstallCorner: 0, isDefault: false, color: '', description: '', ...p,
});
const light = (id: string, title: string, type: LightingCatalogItem['type'], placement: LightingCatalogItem['placement']): LightingCatalogItem => ({
  id, title, type, placement, unit: placement === 'path' ? 'meter' : 'pcs', symbol: '', price: 0, priceInstall: 0, color: '', description: '',
});
const P = (xCm: number, yCm: number) => ({ x: cmToPx(xCm), y: cmToPx(yCm) });

// 5 × 4 m: a top-left, b top-right, c bottom-right, d bottom-left; d–a is a shadow profile
const hall = (): Room => {
  const std = prof('Стандартный ПВХ', { insertGroove: true }), shadow = prof('Теневой', { insertGroove: false });
  return {
    id: 'r', name: 'Зал', points: [P(0, 0), P(500, 0), P(500, 400), P(0, 400)],
    fabricId: 'f', fabric: prof('Матовое белое'),
    profileSegments: [500, 400, 500, 400].map((cm, i) => ({ edgeIndex: i, profileId: i === 3 ? 'sh' : 'st', profile: i === 3 ? shadow : std, lengthM: cm / 100 })),
    lighting: [
      { id: 'l1', kind: 'point', catalogItemId: 'sp', catalogItem: light('sp', 'Спот GX53', 'spot', 'point'), ...P(100, 80) },
      { id: 'led', kind: 'path', catalogItemId: 'led', catalogItem: light('led', 'LED-лента', 'strip', 'path'), points: [P(50, 350), P(450, 350)], lengthM: 4 },
      { id: 'l2', kind: 'point', catalogItemId: 'ch', catalogItem: light('ch', 'Люстра', 'chandelier', 'point'), ...P(250, 200) },
    ],
    selectedAccessories: [], selectedNiches: [],
    selectedServices: [{ id: 's', serviceId: 's', service: { id: 's', title: 'Демонтаж', price: 0, priceInstall: 0, description: '' }, quantity: 1 }],
    areaSqm: 20, perimeterM: 18, visualization: null,
    insertId: 'iw', insert: { id: 'iw', title: 'Вставка-заглушка белая', color: '#fff', price: 40, priceInstall: 20, isDefault: true, description: '' },
  };
};

describe('anchorsFor', () => {
  it('ties a point to the nearest wall and the nearest one across it', () => {
    // 80 cm from a–b, 100 cm from d–a; b–c is 400 away and parallel to d–a, so not the second
    expect(anchorsFor(hall(), P(100, 80))).toEqual([{ wall: 'a–b', cm: 80 }, { wall: 'd–a', cm: 100 }]);
    // in the middle: a–b (200) ties with c–d, the first in outline order wins; across it, d–a (250)
    expect(anchorsFor(hall(), P(250, 200))).toEqual([{ wall: 'a–b', cm: 200 }, { wall: 'b–c', cm: 250 }]);
  });
});

describe('crewPlan', () => {
  it('lists walls with length, profile and the insert', () => {
    expect(crewPlan(hall()).walls.map(w => [w.name, w.lengthCm, w.profile, w.insert])).toEqual([
      ['a–b', 500, 'Стандартный ПВХ', true], ['b–c', 400, 'Стандартный ПВХ', true],
      ['c–d', 500, 'Стандартный ПВХ', true], ['d–a', 400, 'Теневой', false],
    ]);
  });

  it('numbers point lights first, then line lights by their start', () => {
    const l = crewPlan(hall()).lights;
    expect(l.map(x => [x.n, x.title, x.path])).toEqual([[1, 'Спот GX53', false], [2, 'Люстра', false], [3, 'LED-лента', true]]);
    expect(l[2]).toMatchObject({ lengthM: 4, anchors: [{ wall: 'c–d', cm: 50 }, { wall: 'd–a', cm: 50 }] });
  });

  it('brings the fabric and the workshop list, not the services', () => {
    const m = crewPlan(hall()).materials.map(x => [x.title, x.qty, x.unit]);
    expect(m).toEqual([
      ['Матовое белое', 20, 'm2'],
      ['Спот GX53', 1, 'pcs'], ['LED-лента', 4, 'm'], ['Люстра', 1, 'pcs'],
      ['Стандартный ПВХ', 14, 'm'], ['Теневой', 4, 'm'], ['Вставка-заглушка белая', 14, 'm'],
    ]);
  });
});
