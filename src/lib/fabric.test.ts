import { describe, it, expect } from 'vitest';
import { hexRgb, fabricFinish, profileKind, takesInsert, insertWalls, insertLengthM, shortInsertTitle } from './fabric';

describe('hexRgb', () => {
  it('reads both hex forms, white otherwise', () => {
    expect(hexRgb('#ff8000')).toEqual([255, 128, 0]);
    expect(hexRgb('#f80')).toEqual([255, 136, 0]);
    expect(hexRgb('')).toEqual([255, 255, 255]);
  });
});

describe('fabricFinish / profileKind', () => {
  it('takes the price list field first, else guesses from the title', () => {
    expect(fabricFinish({ title: 'Глянцевое белое' })).toBe('gloss');
    expect(fabricFinish({ title: 'Чёрный лак' })).toBe('gloss');
    expect(fabricFinish({ title: 'Сатин' })).toBe('satin');
    expect(fabricFinish({ title: 'Матовое белое' })).toBe('matte');
    expect(fabricFinish({ title: 'Глянцевое', finish: 'satin' })).toBe('satin');
    expect(fabricFinish(null)).toBe('matte');
    expect(profileKind({ title: 'Теневой EuroKraab' })).toBe('shadow');
    expect(profileKind({ title: 'Парящий с подсветкой' })).toBe('floating');
    expect(profileKind({ title: 'Бесщелевой' })).toBe('gapless');
    expect(profileKind({ title: 'Стандартный ПВХ' })).toBe('standard');
    expect(profileKind({ title: 'Стандартный', profileKind: 'shadow' })).toBe('shadow');
  });
});

describe('insertWalls / insertLengthM', () => {
  it('lists walls in order and counts only standard profiles', () => {
    const p = (title: string, profileKind?: 'shadow') => ({
      id: title, title, price: 0, priceCorner: 0, priceInstall: 0, priceInstallCorner: 0, isDefault: false, color: '', description: '', profileKind,
    });
    const room = { profileSegments: [
      { edgeIndex: 2, profileId: 'a', profile: p('Стандартный ПВХ'), lengthM: 5 },
      { edgeIndex: 0, profileId: 'a', profile: p('Стандартный ПВХ'), lengthM: 5 },
      { edgeIndex: 3, profileId: 's', profile: p('Теневой', 'shadow'), lengthM: 4 },
      { edgeIndex: 1, profileId: 'a', profile: p('Стандартный ПВХ'), lengthM: 4 },
    ] };
    expect(insertWalls(room).map(w => [w.edgeIndex, w.takes, w.lengthM])).toEqual([[0, true, 5], [1, true, 4], [2, true, 5], [3, false, 4]]);
    expect(insertLengthM(room)).toBe(14);
  });
});

describe('shortInsertTitle', () => {
  it('drops the row label in front of the name', () => {
    expect(shortInsertTitle('Вставка-заглушка чёрная', 'Вставка-заглушка')).toBe('Чёрная');
    expect(shortInsertTitle('вставка-заглушка · Белая матовая', 'Вставка-заглушка')).toBe('Белая матовая');
  });
  it('keeps a name that is only the label or starts otherwise', () => {
    expect(shortInsertTitle('Вставка-заглушка', 'Вставка-заглушка')).toBe('Вставка-заглушка');
    expect(shortInsertTitle('Маскировочная лента серая', 'Вставка-заглушка')).toBe('Маскировочная лента серая');
  });
});

describe('takesInsert / profileKind with the insert switch', () => {
  it('without the switch follows the old kind or the title', () => {
    expect(takesInsert({ title: 'Стандартный ПВХ' })).toBe(true);
    expect(takesInsert({ title: 'Теневой EuroKraab' })).toBe(false);
    expect(takesInsert({ title: 'Стандартный', profileKind: 'shadow' })).toBe(false);
  });
  it('the switch wins, and sets strip or gap in the picture', () => {
    expect(takesInsert({ title: 'Теневой', insertGroove: true })).toBe(true);
    expect(profileKind({ title: 'Теневой', insertGroove: true })).toBe('standard');
    // switched off: the gap's look still comes from the title, dark by default
    expect(profileKind({ title: 'Парящий с подсветкой', insertGroove: false })).toBe('floating');
    expect(profileKind({ title: 'Бесщелевой', insertGroove: false })).toBe('gapless');
    expect(profileKind({ title: 'EuroKraab', insertGroove: false })).toBe('shadow');
  });
});
