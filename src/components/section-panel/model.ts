import React, { createContext, useContext, useEffect, useRef } from 'react';
import { resizeOutline, layersOutline, reorderThreeOutline, bulbOutline, albumsOutline, buildOutline, briefcaseOutline } from 'ionicons/icons';
import { Room, ProjectPricing, CatalogItem, LightingCatalogItem, NicheItem, Accessory, AdditionalService, InsertItem } from '../../types';
import { CanvasSelection } from '../CeilingCanvas';
import { Point } from '../../lib/geometry';
import { ItemKind } from '../../lib/pricing';

export type PanelSection = 'diagonals' | 'fabric' | 'profile' | 'lighting' | 'niche' | 'accessories' | 'services';

export const META: Record<PanelSection, { icon: string; color: string; title: string; kind?: ItemKind }> = {
  diagonals:   { icon: resizeOutline,       color: '#F9A825', title: 'sec.diagonals' },
  fabric:      { icon: layersOutline,       color: '#1E88E5', title: 'mat.tabFabric',     kind: 'fabric' },
  profile:     { icon: reorderThreeOutline, color: '#AB47BC', title: 'sec.profile',     kind: 'profile' },
  lighting:    { icon: bulbOutline,         color: '#F9A825', title: 'sec.lighting',    kind: 'lighting' },
  niche:       { icon: albumsOutline,       color: '#00ACC1', title: 'sec.niches',      kind: 'niche' },
  accessories: { icon: buildOutline,        color: '#43A047', title: 'sec.accessories', kind: 'accessory' },
  services:    { icon: briefcaseOutline,    color: '#E53935', title: 'sec.services',    kind: 'service' },
};

/** A list longer than this gets a search field */
export const SEARCH_FROM = 8;

export interface SectionProps {
  section: PanelSection;
  room: Room;
  pricing?: ProjectPricing;
  fabrics: CatalogItem[];
  profiles: CatalogItem[];
  inserts: InsertItem[];
  lightings: LightingCatalogItem[];
  niches: NicheItem[];
  accessories: Accessory[];
  services: AdditionalService[];
  onChange: (partial: Partial<Room>) => void;
  onPlaceLighting: (item: LightingCatalogItem) => void;
  onPlaceNiche: (item: NicheItem) => void;
  /** what's highlighted on the drawing — the wall or diagonal being edited here */
  focus: CanvasSelection | null;
  onFocus: (s: CanvasSelection | null) => void;
  /** the section opened by itself right after the outline was drawn (diagonals: «Все верно» then) */
  afterDraw?: boolean;
  /** close the panel and pick the element on the drawing, where its card has the rest */
  onPickElement: (s: CanvasSelection) => void;
  /** the wall being split (a sub-page of profiles), or null */
  splitWall: number | null;
  onSplitWall: (index: number | null) => void;
  /** a not-yet-applied split — the drawing shows the new corner and parts meanwhile */
  onPreviewRoom: (partial: Partial<Room> | null) => void;
  onToast: (message: string) => void;
  /** typed sizes not yet applied — the drawing shows them meanwhile */
  onPreview: (points: Point[] | null) => void;
  expanded: boolean;
  onExpand: (v: boolean) => void;
  onClose: () => void;
  /** open a new item form of this price-list category (from an empty list) */
  onAddToPriceList: (category: string) => void;
  /** put a room's own accessory or service into the price list, under its own id */
  onSaveToPriceList: (entry: { kind: 'accessory'; item: Accessory } | { kind: 'service'; item: AdditionalService }) => void;
}

/**
 * A section can open a sub-page (e.g. picking one wall's profile). Its title
 * and the way back then take over the panel header instead of the list.
 */
export interface SubPage { crumb: string; title: string; tag?: string; onBack: () => void }

export const SubPageCtx = createContext<(p: SubPage | null) => void>(() => {});

export const AddToPriceCtx = createContext<(category: string) => void>(() => {});

export const useSubPage = (page: SubPage | null, key: unknown) => {
  const set = useContext(SubPageCtx);
  const ref = useRef(page);
  ref.current = page;
  useEffect(() => {
    if (!ref.current) { set(null); return; }
    set({ ...ref.current, onBack: () => ref.current?.onBack() });
    return () => set(null);
  }, [key]);
};

export const matches = (q: string, title: string) => !q.trim() || title.toLowerCase().includes(q.trim().toLowerCase());

/** One choice in «What to add» */
export interface AddChoice {
  id: string;
  sym: React.ReactNode;
  title: string;
  price: string;
  disabled?: boolean;
  onPick: () => void;
}

/** About seven rows — a long price list scrolls inside instead of covering the screen */
export const PICK_MENU_MAX_H = 380;
