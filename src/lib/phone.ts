// International phone numbers: country + local digits, masks per country.
import { COUNTRIES, Country } from './countries';

export type { Country };

const byIso = new Map(COUNTRIES.map(c => [c.iso, c]));
export const countryByIso = (iso: string): Country => byIso.get(iso) ?? byIso.get('RU')!;

/** Country owning a calling code that several countries share (+1, +44, +7 …) */
const MAIN: Record<string, string> = { '1': 'US', '7': 'RU', '39': 'IT', '44': 'GB', '47': 'NO', '61': 'AU', '358': 'FI', '500': 'FK', '590': 'GP' };

const count = (mask: string) => mask.replace(/[^9]/g, '').length;
export const maxDigits = (c: Country) => Math.max(...c.masks.map(count));

/** Local digits laid into the country's mask; a partial number shows as far as it goes. */
export function applyMask(local: string, c: Country): string {
  const mask = c.masks.find(m => count(m) >= local.length) ?? c.masks[c.masks.length - 1];
  let out = '';
  let i = 0;
  for (const ch of mask) {
    if (i >= local.length) break;
    out += ch === '9' ? local[i++] : ch;
  }
  return out;
}

export const placeholder = (c: Country) => c.masks[c.masks.length - 1].replace(/9/g, '_');

export const isValidLocal = (local: string, c: Country) => c.masks.some(m => count(m) === local.length);

/** «+7 (912)345-67-89» */
export const formatIntl = (c: Country, local: string) => `+${c.code} ${applyMask(local, c)}`.trim();

export const toE164 = (c: Country, local: string) => `+${c.code}${local}`;

/**
 * Splits a full number into country and local digits by the longest calling code.
 * Among countries sharing a code the preferred one wins, then the main one.
 * Russian habits: a leading 8 means +7; +7 7xx is Kazakhstan.
 */
export function parsePhone(full: string, preferIso?: string): { country: Country; local: string } {
  let d = full.replace(/\D/g, '');
  if (!full.trim().startsWith('+') && d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  let best: Country[] = [];
  for (const c of COUNTRIES) {
    if (!d.startsWith(c.code)) continue;
    if (!best.length || c.code.length > best[0].code.length) best = [c];
    else if (c.code.length === best[0].code.length) best.push(c);
  }
  if (!best.length) return { country: countryByIso(preferIso ?? 'RU'), local: d };
  const code = best[0].code;
  const local = d.slice(code.length);
  const pick = code === '7'
    ? countryByIso(local[0] === '7' || (!local && preferIso === 'KZ') ? 'KZ' : 'RU')
    : best.find(c => c.iso === preferIso) ?? best.find(c => c.iso === MAIN[code]) ?? best[0];
  return { country: pick, local };
}

/** Display form of a stored E.164 number */
export const formatE164 = (full: string) => {
  const { country, local } = parsePhone(full);
  return formatIntl(country, local);
};

/**
 * Next local digits after the master edits the field. A number typed or pasted
 * with «+» switches the country; a pasted number with the code («7912…», «8912…»)
 * loses it, like in optochka.
 */
export function phoneFieldInput(c: Country, raw: string): { country: Country; local: string } {
  if (raw.trim().startsWith('+')) {
    const p = parsePhone(raw, c.iso);
    return { country: p.country, local: p.local.slice(0, maxDigits(p.country)) };
  }
  let d = raw.replace(/\D/g, '');
  const max = maxDigits(c);
  if (d.length > max) {
    if (d.startsWith(c.code)) d = d.slice(c.code.length);
    else if (c.code === '7' && d[0] === '8' && d.length === 11) d = d.slice(1);
  }
  return { country: c, local: d.slice(0, max) };
}

/** The master's country: region of the device locale, else the app language's country. */
export function defaultCountryIso(locales: readonly string[], appLang: string): string {
  for (const l of locales) {
    const region = l.split(/[-_]/)[1]?.toUpperCase();
    if (region && byIso.has(region)) return region;
  }
  const byLang: Record<string, string> = { ru: 'RU', uk: 'UA', pl: 'PL', de: 'DE', fr: 'FR', es: 'ES', tr: 'TR', en: 'GB' };
  return byLang[appLang] ?? 'RU';
}

/** Country name in the app language */
export function countryName(iso: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(iso) ?? iso;
  } catch {
    return iso;
  }
}
