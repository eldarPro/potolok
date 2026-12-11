// Loader for the Yandex Maps JavaScript API 2.1 — the only maps the app uses.
// The key comes from VITE_YMAPS_KEY (the same «JavaScript API и HTTP Геокодер» key as optochka;
// it is not valid for API v3). Its allowed referrers must include the app's origin
// (https://localhost in the Android app) if the key restricts them.
import { GeoPoint } from '../types';

const KEY = import.meta.env.VITE_YMAPS_KEY;

/** The few pieces of the 2.1 API the address picker uses; coordinates are [lat, lon] */
export interface YMap {
  getCenter(): [number, number];
  setCenter(center: [number, number], zoom?: number, opts?: { duration?: number }): void;
  events: { add(type: string | string[], cb: () => void): void };
  destroy(): void;
}
export interface Ymaps {
  ready(cb?: () => void): Promise<void>;
  Map: new (el: HTMLElement, state: { center: [number, number]; zoom: number; controls: string[] }, opts?: object) => YMap;
  geocode(point: [number, number], opts?: { results?: number; kind?: string }): Promise<{
    geoObjects: { get(i: number): { getAddressLine(): string } | undefined };
  }>;
}

export const hasYandexMaps = () => !!KEY;

const mapLang = (lang: string) =>
  ({ ru: 'ru_RU', uk: 'uk_UA', tr: 'tr_TR' } as Record<string, string>)[lang] ?? 'en_US';

let loading: Promise<Ymaps> | null = null;

/** The API, loaded once; a failed load (offline) is retried on the next call */
export function loadYandexMaps(lang: string): Promise<Ymaps> {
  if (!KEY) return Promise.reject(new Error('no VITE_YMAPS_KEY'));
  const w = window as unknown as { ymaps?: Ymaps };
  if (w.ymaps) return w.ymaps.ready().then(() => w.ymaps!);
  loading ??= new Promise<Ymaps>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `https://api-maps.yandex.ru/2.1/?apikey=${encodeURIComponent(KEY)}&lang=${mapLang(lang)}`;
    s.async = true;
    s.onload = () => (w.ymaps ? w.ymaps.ready().then(() => resolve(w.ymaps!), reject) : reject(new Error('ymaps missing')));
    s.onerror = () => { s.remove(); reject(new Error('ymaps load failed')); };
    document.head.appendChild(s);
  }).catch(e => { loading = null; throw e; });
  return loading;
}

/** The house at a point by Yandex's own geocoder — when our server can't say (offline from it, no account) */
export async function yandexAddressAt(ymaps: Ymaps, p: GeoPoint): Promise<string | null> {
  try {
    const res = await ymaps.geocode([p.lat, p.lon], { results: 1, kind: 'house' });
    return res.geoObjects.get(0)?.getAddressLine() ?? null;
  } catch { return null; }
}

const LAST_KEY = 'ceiling_map_last';
/** Moscow — only until the master has picked a first point or allowed GPS */
const FALLBACK: GeoPoint = { lat: 55.7558, lon: 37.6173 };

/** Where the map opens when the project has no point yet: the last picked one */
export function lastMapCenter(): GeoPoint | null {
  try {
    const p = JSON.parse(localStorage.getItem(LAST_KEY) ?? 'null');
    return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null;
  } catch { return null; }
}
export const fallbackCenter = () => lastMapCenter() ?? FALLBACK;
export const saveMapCenter = (p: GeoPoint) => localStorage.setItem(LAST_KEY, JSON.stringify(p));
