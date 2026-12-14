import { useMemo, useSyncExternalStore } from 'react';
import { useT } from './i18n';
import { APPLIED_EVENT, CHANGED_EVENT, notifyChanged } from './dataEvents';
import { UNITS_KEY } from './currency';
import { INCH_PRECISION_KEY, IMPERIAL_STYLE_KEY, METRIC_STYLE_KEY, UnitPrefs, Units, loadUnitPrefs, makeUnits, unitLabels } from './units';

// The master's units on screen; re-renders when they change here or arrive from the cloud.

const subscribe = (cb: () => void) => {
  window.addEventListener(CHANGED_EVENT, cb);
  window.addEventListener(APPLIED_EVENT, cb);
  return () => { window.removeEventListener(CHANGED_EVENT, cb); window.removeEventListener(APPLIED_EVENT, cb); };
};
const snapshot = () => {
  const p = loadUnitPrefs();
  return `${p.system}|${p.style}|${p.precision}|${p.metric}`;
};

export function useUnits(): Units {
  const { t, lang } = useT();
  const key = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => makeUnits(loadUnitPrefs(), unitLabels(t)), [key, lang]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function saveUnitPrefs(patch: Partial<UnitPrefs>): void {
  if (patch.system) localStorage.setItem(UNITS_KEY, patch.system);
  if (patch.style) localStorage.setItem(IMPERIAL_STYLE_KEY, patch.style);
  if (patch.precision) localStorage.setItem(INCH_PRECISION_KEY, String(patch.precision));
  if (patch.metric) localStorage.setItem(METRIC_STYLE_KEY, patch.metric);
  notifyChanged();
}
