// Constants the drawing and its marks share

// A wall can bow at most into a full semicircle. Capping here (rather than
// higher) keeps the arc's projection onto its own chord monotonic, so the
// edgeWouldCrossRoom check can't be fooled by a reflex arc looping
// around a shared corner without technically crossing a wall segment.
export const MAX_WALL_BULGE = 1;

// How close (screen px) a dragged niche end must come to a magnet to stick
export const NICHE_SNAP_PX = 14;

/** Niche colour on the drawing */
export const NICHE = '#00ACC1';
