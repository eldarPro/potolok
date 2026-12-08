import { LightingCatalogItem, Room, RoomLightingPath, RoomNicheElement } from '../types';
import { Point } from './geometry';
import { crossLine, nicheMetrics, nicheShape } from './nicheGeometry';
import { insideContour } from './nicheInside';
import { uuid } from './uuid';

/** Where an LED strip in a niche runs: along the canvas edge of the niche */
export function nicheStripLine(room: Room, n: RoomNicheElement): Point[] | null {
  if (n.kind === 'path') return n.points;
  if (n.kind === 'wall') return nicheShape(room, n)?.inner ?? null;
  if (n.kind === 'cross') return crossLine(room, n);
  if (n.kind === 'inside') return insideContour(n);
  return null;
}

/** The strip tied to this niche, if any */
export function nicheLight(room: Room, nicheElementId: string): RoomLightingPath | null {
  return (room.lighting ?? []).find((l): l is RoomLightingPath => l.kind === 'path' && l.nicheElementId === nicheElementId) ?? null;
}

/** A strip for a niche: the first LED strip of the price list, else any line light */
export function defaultStrip(lightings: LightingCatalogItem[]): LightingCatalogItem | null {
  const paths = lightings.filter(l => l.placement === 'path');
  return paths.find(l => l.type === 'strip') ?? paths[0] ?? null;
}

/** Turns the niche's strip on (with this catalog item) or off */
export function setNicheLight(room: Room, n: RoomNicheElement, strip: LightingCatalogItem | null): Room {
  const lighting = (room.lighting ?? []).filter(l => !(l.kind === 'path' && l.nicheElementId === n.id));
  if (!strip) return { ...room, lighting };
  const line = nicheStripLine(room, n);
  const m = nicheMetrics(room, n);
  if (!line || !m) return { ...room, lighting };
  const light: RoomLightingPath = {
    id: uuid(), kind: 'path', catalogItemId: strip.id, catalogItem: { ...strip },
    points: line.map(p => ({ x: p.x, y: p.y })), lengthM: m.lengthM, nicheElementId: n.id,
  };
  return { ...room, lighting: [...lighting, light] };
}

/** Sets the strip's length by hand; null goes back to the whole niche */
export function setNicheLightLength(room: Room, lightId: string, lengthM: number | null): Room {
  return syncNicheLights({
    ...room,
    lighting: (room.lighting ?? []).map(l => l.id === lightId && l.kind === 'path'
      ? (lengthM == null ? { ...l, lengthSet: undefined } : { ...l, lengthM, lengthSet: true })
      : l),
  });
}

const sameLine = (a: Point[] | undefined, b: Point[]) =>
  Array.isArray(a) && a.length === b.length && a.every((p, i) => Math.abs(p.x - b[i].x) < 0.5 && Math.abs(p.y - b[i].y) < 0.5);

/** A niche stored in an older shape can't be measured: it counts as having no line */
const attempt = <T>(f: () => T): T | null => { try { return f(); } catch { return null; } };

/**
 * Strips tied to a niche follow it: the line and (unless typed by hand) the length
 * are taken from the niche again; a strip whose niche is gone goes with it.
 */
export function syncNicheLights(room: Room): Room {
  const lights = room.lighting ?? [];
  if (!lights.some(l => l.kind === 'path' && l.nicheElementId)) return room;
  let changed = false;
  const lighting = lights.flatMap(l => {
    if (l.kind !== 'path' || !l.nicheElementId) return [l];
    const n = (room.selectedNiches ?? []).find(x => x.id === l.nicheElementId);
    let line: Point[] | null, m: ReturnType<typeof nicheMetrics>;
    try {
      line = n ? nicheStripLine(room, n) : null;
      m = n ? nicheMetrics(room, n) : null;
    } catch { return [l]; } // a niche in an older shape: its strip stays as it was
    if (!line || !m) { changed = true; return []; }
    const lengthM = l.lengthSet ? l.lengthM : m.lengthM;
    if (sameLine(l.points, line) && Math.abs(l.lengthM - lengthM) < 1e-9) return [l];
    changed = true;
    return [{ ...l, points: line.map(p => ({ x: p.x, y: p.y })), lengthM }];
  });
  return changed ? { ...room, lighting } : room;
}

/**
 * Strips added before they were tied to a niche were copies of its line:
 * tie each such strip to the niche it lies on (one strip per niche).
 */
export function linkNicheLights(room: Room): Room {
  const lights = room.lighting ?? [];
  if (!lights.some(l => l.kind === 'path' && !l.nicheElementId)) return room;
  const taken = new Set(lights.flatMap(l => l.kind === 'path' && l.nicheElementId ? [l.nicheElementId] : []));
  let changed = false;
  const lighting = lights.map(l => {
    if (l.kind !== 'path' || l.nicheElementId) return l;
    const n = (room.selectedNiches ?? []).find(x => {
      if (taken.has(x.id)) return false;
      const line = attempt(() => nicheStripLine(room, x));
      return !!line && sameLine(l.points, line);
    });
    if (!n) return l;
    taken.add(n.id);
    changed = true;
    return { ...l, nicheElementId: n.id };
  });
  return changed ? { ...room, lighting } : room;
}
