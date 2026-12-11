import type { CatalogItem, FabricFinish, ProfileKind, Room } from '../types';

/** "#rgb"/"#rrggbb" → [r, g, b]; anything else is white (the usual fabric) */
export function hexRgb(hex: string | null | undefined): [number, number, number] {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex ?? '').trim());
  if (!m) return [255, 255, 255];
  const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** The fabric's finish as set in the price list, else guessed from its title (all 8 languages) */
export function fabricFinish(item: Pick<CatalogItem, 'title' | 'finish'> | null | undefined): FabricFinish {
  if (item?.finish) return item.finish;
  const t = item?.title ?? '';
  if (/глян|лак|gloss|lack|brillant|brill|parlak|połysk|lakier/i.test(t)) return 'gloss';
  if (/сатин|satin|saten|satyn/i.test(t)) return 'satin';
  return 'matte';
}

type ProfileLook = Pick<CatalogItem, 'title' | 'profileKind' | 'insertGroove'>;

/** The kind an older price list stored, else guessed from the title */
function storedKind(item: ProfileLook | null | undefined): ProfileKind {
  if (item?.profileKind) return item.profileKind;
  const t = item?.title ?? '';
  if (/тенев|тіньов|shadow|schatten|ombre|sombra|gölge|cieni/i.test(t)) return 'shadow';
  if (/парящ|ширяюч|float|schweb|flottant|flotante|yüzen|lewit|подсвет/i.test(t)) return 'floating';
  if (/бесщел|безщіл|gapless|fugenlos|sans fente|sin ranura|boşluksuz|bezszczel/i.test(t)) return 'gapless';
  return 'standard';
}

/** Whether the profile has a groove for the insert strip — the price list's switch, else its kind */
export const takesInsert = (item: ProfileLook | null | undefined): boolean =>
  item?.insertGroove ?? storedKind(item) === 'standard';

/**
 * How the profile looks at the wall (3D picture). The insert switch decides strip or gap;
 * which gap — lit, none or dark — comes from the old kind or the title, dark by default.
 */
export function profileKind(item: ProfileLook | null | undefined): ProfileKind {
  const kind = storedKind(item);
  if (item?.insertGroove === true) return 'standard';
  if (item?.insertGroove === false && kind === 'standard') return 'shadow';
  return kind;
}

export interface InsertWall {
  /** the wall's first corner — the label comes from edgeLabel(points, edgeIndex) */
  edgeIndex: number;
  profileTitle: string;
  lengthM: number;
  /** a standard profile: its gap takes the insert */
  takes: boolean;
}

/** Each profiled wall in wall order and whether it takes the insert strip — the "why" behind its metres */
export const insertWalls = (room: Pick<Room, 'profileSegments'>): InsertWall[] =>
  [...(room.profileSegments ?? [])].sort((a, b) => a.edgeIndex - b.edgeIndex).map(s => ({
    edgeIndex: s.edgeIndex, profileTitle: s.profile.title, lengthM: s.lengthM,
    takes: takesInsert(s.profile),
  }));

/**
 * An insert's name without the row's own label in front: «Вставка-заглушка чёрная» → «Чёрная»
 * next to «Вставка-заглушка». A name that is only the label, or doesn't start with it, stays whole.
 */
export function shortInsertTitle(title: string, label: string): string {
  const t = title.trim();
  if (!label || !t.toLowerCase().startsWith(label.toLowerCase())) return t;
  const rest = t.slice(label.length).replace(/^[\s·:–—-]+/, '');
  return rest ? rest[0].toUpperCase() + rest.slice(1) : t;
}

/** Total length of walls whose profile takes an insert strip (standard ones), m */
export const insertLengthM = (room: Pick<Room, 'profileSegments'>) =>
  (room.profileSegments ?? []).filter(s => takesInsert(s.profile)).reduce((m, s) => m + s.lengthM, 0);
