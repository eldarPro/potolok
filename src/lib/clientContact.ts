// Client contact details on a project: phone matching, a fallback title, the crew's access line.
import { GeoPoint, Project } from '../types';
import { parsePhone, toE164 } from './phone';

/** Shortest local part that still identifies a number; shorter is a number being typed */
const MIN_LOCAL = 7;

/**
 * Comparable form of a stored phone («+7 (912)345-67-89», «8 912 345 67 89», «+79123456789»
 * are the same number). Empty for blanks and partial numbers.
 */
export function phoneKey(raw: string | undefined): string {
  if (!raw || raw.replace(/\D/g, '').length < MIN_LOCAL) return '';
  const { country, local } = parsePhone(raw);
  return local.length >= MIN_LOCAL ? toE164(country, local) : '';
}

/** The latest project of a client with this phone — offered instead of a duplicate */
export function findByPhone(projects: Project[], raw: string): Project | null {
  const key = phoneKey(raw);
  if (!key) return null;
  let best: Project | null = null;
  for (const p of projects) {
    if (phoneKey(p.phone) !== key) continue;
    if (!best || p.updatedAt > best.updatedAt) best = p;
  }
  return best;
}

/** What to call a project whose client has no name yet: the address, then the phone */
export const projectTitle = (p: Pick<Project, 'clientName' | 'address' | 'phone'>) =>
  p.clientName.trim() || p.address.trim() || p.phone.trim();

/** Offline fallback for an address: coordinates the master can paste into a map */
export const coordsText = (lat: number, lon: number) => `${lat.toFixed(5)}, ${lon.toFixed(5)}`;

/** «60.03849, 30.25119» back into a point (an address saved offline); null for anything else */
export function parseCoords(text: string): GeoPoint | null {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export type AccessField = 'entrance' | 'floor' | 'intercom';
export const ACCESS_FIELDS: AccessField[] = ['entrance', 'floor', 'intercom'];

/** «подъезд 2, этаж 9, домофон 41К» for the crew; empty when nothing is filled */
export function accessLine(p: Partial<Record<AccessField, string>>, label: (f: AccessField) => string): string {
  return ACCESS_FIELDS
    .map(f => [f, p[f]?.trim()] as const)
    .filter(([, v]) => v)
    .map(([f, v]) => `${label(f)} ${v}`)
    .join(', ');
}

/** International digits of a phone («79123456789») for messenger links; empty for partial numbers */
const intlDigits = (raw: string | undefined) => phoneKey(raw).replace(/\D/g, '');

export const whatsappUrl = (raw: string | undefined) => {
  const d = intlDigits(raw);
  return d ? `https://wa.me/${d}` : '';
};

export const telegramUrl = (raw: string | undefined) => {
  const d = intlDigits(raw);
  return d ? `https://t.me/+${d}` : '';
};

/**
 * Route to the address in Yandex Maps, the only maps the app uses: a car route from where the master is.
 * The point picked on the map wins over the text — it is exact. The https link opens the Yandex Maps
 * app when it is installed, the site otherwise.
 */
export const mapsUrl = (address: string, geo?: GeoPoint) =>
  `https://yandex.ru/maps/?rtext=~${geo ? `${geo.lat}%2C${geo.lon}` : encodeURIComponent(address)}&rtt=auto`;
