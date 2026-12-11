// Native helpers for the new-project sheet: a phone from the address book, GPS, an address at a point.
import { Capacitor } from '@capacitor/core';
import { Contacts } from '@capacitor-community/contacts';
import { Geolocation } from '@capacitor/geolocation';
import { api } from './api';
import { AUTH_MODE, loadSession } from './auth';
import { coordsText } from './clientContact';

export interface PickedContact { name: string; phone: string }

interface WebContact { name?: string[]; tel?: string[] }
interface WebContacts { select(props: string[], opts?: { multiple?: boolean }): Promise<WebContact[]> }
const webContacts = () => (navigator as unknown as { contacts?: WebContacts }).contacts;

/** The app on a phone, or Chrome on Android (Contact Picker API) */
export const canPickContact = () => Capacitor.isNativePlatform() || !!webContacts();

/** null when the master closed the picker or the contact has no phone */
export async function pickContact(): Promise<PickedContact | null> {
  if (Capacitor.isNativePlatform()) {
    const { contact } = await Contacts.pickContact({ projection: { name: true, phones: true } });
    const phones = contact.phones ?? [];
    const phone = (phones.find(p => p.isPrimary) ?? phones[0])?.number ?? '';
    const n = contact.name;
    const name = n?.display || [n?.given, n?.family].filter(Boolean).join(' ');
    return phone ? { name: name ?? '', phone } : null;
  }
  const [c] = (await webContacts()?.select(['name', 'tel'])) ?? [];
  return c?.tel?.[0] ? { name: c.name?.[0] ?? '', phone: c.tel[0] } : null;
}

export type Position = { ok: true; lat: number; lon: number } | { ok: false; reason: 'denied' | 'unavailable' };

/** Where the master stands (GPS) */
export async function currentPosition(): Promise<Position> {
  try {
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    return { ok: true, lat: pos.coords.latitude, lon: pos.coords.longitude };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).toLowerCase();
    return { ok: false, reason: msg.includes('denied') || msg.includes('permission') ? 'denied' : 'unavailable' };
  }
}

/**
 * The street address at a point. Without the server or the network it falls back to
 * coordinates (exact: false) — still enough for the crew's navigator.
 */
export async function addressAt(lat: number, lon: number): Promise<{ address: string; exact: boolean }> {
  const token = loadSession()?.token;
  if (AUTH_MODE === 'server' && token) {
    try {
      const r = await api<{ address: string | null }>(`/geocode/reverse?lat=${lat}&lon=${lon}`, { token });
      if (r.address) return { address: r.address, exact: true };
    } catch { /* offline or the provider is down — coordinates below */ }
  }
  return { address: coordsText(lat, lon), exact: false };
}
