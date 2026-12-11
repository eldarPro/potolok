import { describe, expect, it } from 'vitest';
import { Project } from '../types';
import { accessLine, coordsText, findByPhone, mapsUrl, parseCoords, phoneKey, projectTitle, telegramUrl, whatsappUrl } from './clientContact';

const proj = (id: string, phone: string, updatedAt: string, clientName = ''): Project =>
  ({ id, clientName, address: '', phone, notes: '', createdAt: updatedAt, updatedAt, rooms: [] });

describe('phoneKey', () => {
  it('treats the usual Russian spellings as one number', () => {
    const k = '+79123456789';
    expect(phoneKey('+7 (912)345-67-89')).toBe(k);
    expect(phoneKey('8 912 345 67 89')).toBe(k);
    expect(phoneKey('+7 912 345-67-89')).toBe(k);
    expect(phoneKey('79123456789')).toBe(k);
  });
  it('ignores blanks and numbers still being typed', () => {
    expect(phoneKey('')).toBe('');
    expect(phoneKey(undefined)).toBe('');
    expect(phoneKey('+7 (912')).toBe('');
  });
  it('keeps other countries apart', () => {
    expect(phoneKey('+49 30 12345678')).not.toBe(phoneKey('+7 301 234-56-78'));
  });
});

describe('findByPhone', () => {
  const list = [
    proj('old', '89123456789', '2026-11-01T10:00:00Z', 'Анна'),
    proj('new', '+7 912 345-67-89', '2026-12-01T10:00:00Z', 'Анна Смирнова'),
    proj('other', '+7 922 118-40-02', '2026-12-04T10:00:00Z'),
  ];
  it('finds the latest project of that client', () => {
    expect(findByPhone(list, '+7 (912)345-67-89')?.id).toBe('new');
  });
  it('finds nothing for a partial or unknown number', () => {
    expect(findByPhone(list, '+7 (912)34')).toBeNull();
    expect(findByPhone(list, '+7 (900)000-00-00')).toBeNull();
  });
});

describe('projectTitle', () => {
  it('falls back to the address, then the phone', () => {
    expect(projectTitle({ clientName: ' Ольга ', address: 'ул. Садовая, 3', phone: '+7' })).toBe('Ольга');
    expect(projectTitle({ clientName: '', address: 'ул. Садовая, 3', phone: '+7 912' })).toBe('ул. Садовая, 3');
    expect(projectTitle({ clientName: '', address: '', phone: '+7 912 345-67-89' })).toBe('+7 912 345-67-89');
    expect(projectTitle({ clientName: '', address: '', phone: '' })).toBe('');
  });
});

describe('accessLine', () => {
  const label = (f: string) => ({ entrance: 'подъезд', floor: 'этаж', intercom: 'домофон' }[f]!);
  it('lists only what is filled, in a fixed order', () => {
    expect(accessLine({ intercom: '41К', entrance: '2', floor: ' 9 ' }, label)).toBe('подъезд 2, этаж 9, домофон 41К');
    expect(accessLine({ floor: '9' }, label)).toBe('этаж 9');
    expect(accessLine({}, label)).toBe('');
  });
});

it('coordsText rounds to about a metre', () => {
  expect(coordsText(55.7510123, 37.6180987)).toBe('55.75101, 37.61810');
});

describe('messenger links', () => {
  it('use the international number whatever way it was typed', () => {
    expect(whatsappUrl('8 913 000-11-22')).toBe('https://wa.me/79130001122');
    expect(telegramUrl('+7 (913) 000-11-22')).toBe('https://t.me/+79130001122');
  });
  it('are empty for a partial number', () => {
    expect(whatsappUrl('913')).toBe('');
    expect(telegramUrl('')).toBe('');
  });
});

describe('mapsUrl', () => {
  it('builds a Yandex Maps car route to the address', () => {
    expect(mapsUrl('ул. Ленина, 24'))
      .toBe('https://yandex.ru/maps/?rtext=~%D1%83%D0%BB.%20%D0%9B%D0%B5%D0%BD%D0%B8%D0%BD%D0%B0%2C%2024&rtt=auto');
  });

  it('routes to the picked point when there is one', () => {
    expect(mapsUrl('ул. Ленина, 24', { lat: 60.03849, lon: 30.25119 }))
      .toBe('https://yandex.ru/maps/?rtext=~60.03849%2C30.25119&rtt=auto');
  });
});

describe('parseCoords', () => {
  it('reads coordinates saved instead of an address', () => {
    expect(parseCoords(coordsText(60.03849, 30.25119))).toEqual({ lat: 60.03849, lon: 30.25119 });
    expect(parseCoords(' -33.5;151.2 ')).toEqual({ lat: -33.5, lon: 151.2 });
  });

  it('ignores addresses and impossible points', () => {
    expect(parseCoords('ул. Ленина, 24')).toBeNull();
    expect(parseCoords('95, 30')).toBeNull();
    expect(parseCoords('')).toBeNull();
  });
});
