export interface RoomProfileSegment {
  edgeIndex: number;
  profileId: string;
  profile: CatalogItem;
  lengthM: number;
}

/** How a fabric's surface looks — matte, satin (soft sheen) or gloss (mirror-like) */
export type FabricFinish = 'matte' | 'satin' | 'gloss';

/** How a wall profile shows at the canvas edge: an insert strip (standard), a
 *  dark gap (shadow), a lit gap (floating) or nothing at all (gapless).
 *  Not picked in the price list any more — see insertGroove and profileKind() */
export type ProfileKind = 'standard' | 'shadow' | 'floating' | 'gapless';

/** Insert strip pressed into a standard profile's gap at the wall; priced per metre */
export interface InsertItem {
  id: string;
  title: string;
  /** strip colour — not always the fabric's */
  color: string;
  price: number;
  priceInstall: number;
  isDefault: boolean;
  description: string;
}

/** A fabric or a wall profile in the price list (they share the shape) */
export interface CatalogItem {
  id: string;
  title: string;
  price: number;
  priceCorner: number;
  priceInstall: number;
  priceInstallCorner: number;
  isDefault: boolean;
  color: string;
  description: string;
  /** fabrics only; unset — guessed from the title (see fabricFinish) */
  finish?: FabricFinish;
  /** profiles only; set by older versions of the price list, still read (see profileKind) */
  profileKind?: ProfileKind;
  /** profiles only: has a groove for an insert strip; unset — from profileKind / the title (see takesInsert) */
  insertGroove?: boolean;
}

export interface AdditionalService {
  id: string;
  title: string;
  price: number;
  priceInstall: number;
  description: string;
}

export interface RoomServiceItem {
  id: string;
  serviceId: string;
  service: AdditionalService;
  quantity: number;
}

// 'perimeter' — priced per running meter, 'pcs' — per piece
export type NicheUnit = 'perimeter' | 'pcs';

// 'curtain' — a curtain-track profile (ПК-5, ПК-15, ПК-14): the niche itself
// carries the hooks, nothing else to buy; 'cornice' — a niche (timber, Sigma,
// БП-40, plasterboard) a separate cornice is hung in.
export type NicheType = 'curtain' | 'cornice';

export interface NicheItem {
  id: string;
  title: string;
  unit: NicheUnit;
  price: number;
  priceInstall: number;
  description: string;
  type?: NicheType;
  /** per end cap closing a niche end that stops short of a wall */
  priceCap?: number;
  priceInstallCap?: number;
  /** per turn of a drawn niche */
  priceCorner?: number;
  priceInstallCorner?: number;
  /** 'cornice' type only: the cornice hung in it, per meter */
  priceCornice?: number;
  priceInstallCornice?: number;
  /** extra per meter of a niche bent into an arc (round, curved sides) */
  priceCurve?: number;
  priceInstallCurve?: number;
}

export interface Accessory {
  id: string;
  title: string;
  price: number;
  priceInstall: number;
  unit: string;
  description: string;
}

export interface RoomAccessoryItem {
  id: string;
  accessoryId: string;
  accessory: Accessory;
  quantity: number;
}

// A 'pcs'-unit niche is added manually with a quantity stepper; a
// 'perimeter'-unit niche is instead drawn on the canvas as a line from wall
// to wall — or stopping short of one, where an end cap closes it — so it
// carries its own geometry and a length derived from it.
export interface RoomNicheCount {
  id: string;
  kind: 'count';
  nicheId: string;
  niche: NicheItem;
  quantity: number;
}

export interface RoomNichePath {
  id: string;
  kind: 'path';
  nicheId: string;
  niche: NicheItem;
  points: { x: number; y: number }[];
  lengthM: number;
  /** end caps billed — set to the ends left free of a wall when drawn */
  caps?: number;
  /** false when the separate cornice isn't billed (the client has their own) */
  cornice?: boolean;
}

// A niche set against the room's walls: it runs along `edges` (consecutive
// walls in outline order — one wall, or several around a bay window), stops
// `startCm`/`endCm` short of the chain's first/last corner, and takes
// `depthCm` off the canvas. Kept in cm from the corners, so it stays put when
// the walls are resized.
export interface RoomNicheWall {
  id: string;
  kind: 'wall';
  nicheId: string;
  niche: NicheItem;
  edges: number[];
  depthCm: number;
  startCm: number;
  endCm: number;
  /** false when the separate cornice isn't billed (the client has their own) */
  cornice?: boolean;
}

/** A point on a wall: `cm` from the wall's start corner */
export interface WallPoint {
  edge: number;
  cm: number;
}

// A niche straight across the room, from one wall to another — a curtain
// zoning off a bed or a wardrobe. It splits the ceiling: the canvas stays one
// (no area lost), but each end adds corners where it meets the wall.
export interface RoomNicheCross {
  id: string;
  kind: 'cross';
  nicheId: string;
  niche: NicheItem;
  a: WallPoint;
  b: WallPoint;
  /** how wide the profile or niche is across the ceiling, between the two canvas edges */
  widthCm?: number;
  /** false when the separate cornice isn't billed (the client has their own) */
  cornice?: boolean;
}

// A niche inside the room, clear of the walls: a closed contour stored like
// the room outline (canvas px, `bulge` on a point bends the side after it).
// 'circle' and 'rect' keep their shape and are sized in the card; 'points'
// is any contour, moved point by point.
export type InsideShape = 'circle' | 'rect' | 'points';

export interface RoomNicheInside {
  id: string;
  kind: 'inside';
  nicheId: string;
  niche: NicheItem;
  shape: InsideShape;
  points: { x: number; y: number; bulge?: number }[];
  /** false when the separate cornice isn't billed (the client has their own) */
  cornice?: boolean;
}

export type RoomNicheElement = RoomNicheCount | RoomNichePath | RoomNicheWall | RoomNicheCross | RoomNicheInside;

// --- Lighting catalog ---

export type LightingType = 'spot' | 'strip' | 'line' | 'chandelier' | 'track' | 'track_spot';
export type LightingPlacement = 'point' | 'path';
export type LightingUnit = 'pcs' | 'meter';

export interface LightingCatalogItem {
  id: string;
  title: string;
  type: LightingType;
  placement: LightingPlacement;
  unit: LightingUnit;
  symbol: string;
  price: number;
  priceInstall: number;
  color: string;
  description: string;
}

// --- Room lighting elements ---

export interface RoomLightingPoint {
  id: string;
  kind: 'point';
  catalogItemId: string;
  catalogItem: LightingCatalogItem;
  x: number;
  y: number;
}

export interface RoomLightingPath {
  id: string;
  kind: 'path';
  catalogItemId: string;
  catalogItem: LightingCatalogItem;
  points: { x: number; y: number }[];
  lengthM: number;
  /** id of the room niche it runs along: its line and length then follow the niche */
  nicheElementId?: string;
  /** length typed by hand (part of the niche, or with a margin) — kept when the niche changes */
  lengthSet?: boolean;
}

export type RoomLightingElement = RoomLightingPoint | RoomLightingPath;

// --- AI photo visualization ---

export interface VisualizationVersion {
  id: string;
  image: string; // data URL (base64 JPEG)
  prompt: string; // '' for the original, unedited photo
  createdAt: string;
  /** A 3D sketch, not a photo: the next edit has to turn it into a photo first */
  sketch?: boolean;
}

export interface RoomVisualization {
  // [0] is the original photo; each later entry is a generated edit of the
  // one before it, so the last entry is always the current image.
  versions: VisualizationVersion[];
}

/** A quick visualization on a client's photo, made before there is a project for it */
export interface Fitting {
  id: string;
  createdAt: string;
  updatedAt: string;
  visualization: RoomVisualization;
}

// --- Room & Project ---

export interface Room {
  id: string;
  name: string;
  /** label — the corner's letter, set once a wall has been split (see vertexLabels) */
  points: { x: number; y: number; bulge?: number; label?: string }[];
  fabricId: string | null;
  fabric: CatalogItem | null;
  profileSegments: RoomProfileSegment[];
  lighting: RoomLightingElement[];
  selectedAccessories: RoomAccessoryItem[];
  selectedServices: RoomServiceItem[];
  selectedNiches: RoomNicheElement[];
  areaSqm: number;
  perimeterM: number;
  visualization: RoomVisualization | null;
  /** Diagonal hints on the drawing; undefined = shown */
  showDiagonals?: boolean;
  /** Diagonals hidden one by one (diagonalKey) */
  hiddenDiagonals?: string[];
  /** This room's own film shrink for the workshop; unset — the order's */
  shrink?: Shrink;
  /** Insert strip along the standard-profile walls; unset/null — none */
  insertId?: string | null;
  insert?: InsertItem | null;
}

/**
 * Film shrink for the workshop order, in %: one figure for the whole sheet,
 * or — film shrinks differently along and across the roll — one along the
 * drawing's length (left to right) and one along its width (top to bottom).
 */
export interface Shrink {
  pct: number;
  axes?: { x: number; y: number };
  /** one percent in use while `axes` stays kept for switching back */
  one?: boolean;
}

// --- Project pricing (layered over the price list) ---

/** Project-wide price for one price-list item; unset fields keep the price-list value */
export interface PriceOverride {
  price?: number;
  priceCorner?: number;
  priceInstall?: number;
  priceInstallCorner?: number;
}

/** A free-form estimate line: positive adds, negative subtracts */
export interface EstimateAdjustment {
  id: string;
  title: string;
  amount: number;
}

export interface ProjectPricing {
  /** keyed by price-list item id */
  overrides: Record<string, PriceOverride>;
  discountPct: number;
  clientLines: EstimateAdjustment[];
  workerLines: EstimateAdjustment[];
}

export type AdvanceMethod = 'transfer' | 'cash' | 'card';

/** Prepayment the client sent before the work; counted toward the estimate total */
export interface ProjectAdvance {
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  method: AdvanceMethod;
}

/** approval — set on creation; the rest the master sets by hand */
export type ProjectStatus = 'approval' | 'inWork' | 'done' | 'cancelled';

export interface GeoPoint { lat: number; lon: number }

export interface Project {
  id: string;
  clientName: string;
  address: string;
  /** The point picked on the map for the address; missing = typed by hand or older project */
  geo?: GeoPoint;
  phone: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  rooms: Room[];
  pricing?: ProjectPricing;
  /** missing on projects saved before statuses existed = approval */
  status?: ProjectStatus;
  advance?: ProjectAdvance;
  /** The master's note at the bottom of the workshop order; missing = none */
  workshopNote?: string;
  /** How the crew gets in; missing on older projects = not filled */
  entrance?: string;
  floor?: string;
  intercom?: string;
  /** ISO 4217 code the project is priced in; missing on older projects = the master's currency */
  currency?: string;
}

export interface MasterProfile {
  name: string;
  company: string;
  phone: string;
  city: string;
  email: string;
  /** Square logo or photo (data URL) for the estimate letterhead; missing = none */
  logo?: string;
}
