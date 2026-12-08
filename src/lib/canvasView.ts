// How the drawing sits on screen: pan/zoom (viewport) and the drawing's own
// rotation, and the two-finger gesture that changes them. Pure math — the
// state lives in components/useCanvasView.ts.

type Pt = { x: number; y: number };

export interface Viewport { x: number; y: number; scale: number }

/** In stage (pre-viewport) coordinates a world point p is drawn at R(angle)·p + (x, y) */
export interface Rotation { angle: number; x: number; y: number }
export const NO_ROTATION: Rotation = { angle: 0, x: 0, y: 0 };

// Deep enough to pull apart corners a few cm apart — marks and text keep
// their screen size at any zoom, so zooming in really does make room.
export const MAX_ZOOM = 20;
// Zoom-out floor; a room too big to fit at it lowers the floor to half its
// fit scale, so a pinch can always get back to (and past) the whole outline.
export const MIN_ZOOM = 0.2;

// A two-finger gesture is either a rotate or a zoom/pan, never both: it does
// nothing until one movement clears its threshold, then stays locked to that
// mode until the fingers lift — so a twist doesn't zoom when the fingers
// drift apart a little, and a pinch doesn't wobble the drawing.
export const ROTATE_START_DEG = 8;
export const ZOOM_START_RATIO = 1.1;  // finger spread change (either way)
export const PAN_START_PX = 20;       // midpoint travel
// While rotating, the drawing sticks to a multiple of 90° within this angle,
// making it easy to get back to the original orientation.
export const ROTATE_SNAP_DEG = 4;

export const rotatePt = (p: Pt, deg: number): Pt => {
  const r = deg * Math.PI / 180;
  const c = Math.cos(r), s = Math.sin(r);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
};

/** An angle brought into (−180°, 180°] */
export const normDeg = (deg: number) => ((deg % 360) + 540) % 360 - 180;

/** World points where the rotated drawing puts them, in stage coordinates */
export const rotated = (pts: Pt[], rot: Rotation): Pt[] =>
  pts.map(p => { const q = rotatePt(p, rot.angle); return { x: q.x + rot.x, y: q.y + rot.y }; });

/** Zoom by `ratio` around the screen point (mx, my), clamped, then pan by (dx, dy) */
export function zoomAround(v: Viewport, mx: number, my: number, ratio: number, minZoom: number, dx = 0, dy = 0): Viewport {
  // at a zoom limit, anchor what the clamp actually applied
  const scale = Math.min(MAX_ZOOM, Math.max(minZoom, v.scale * ratio)), r = scale / v.scale;
  return { scale, x: mx - (mx - v.x) * r + dx, y: my - (my - v.y) * r + dy };
}

/**
 * The view that fits an outline (already rotated, stage coords) on a W×H canvas
 * with `padTop` kept clear above it; and the zoom-out floor that goes with it.
 */
export function fitViewport(shown: Pt[], width: number, height: number, padTop: number): { to: Viewport; minZoom: number } {
  const xs = shown.map(p => p.x), ys = shown.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const bw = maxX - minX || 1, bh = maxY - minY || 1;
  // a canvas squeezed by the section panel keeps a smaller margin
  const padX = Math.min(60, width * 0.15), padY = Math.min(60, height * 0.15);
  const top = Math.max(padY, padTop);
  const scale = Math.min(MAX_ZOOM, (width - padX * 2) / bw, (height - top - padY) / bh);
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  return {
    to: { scale, x: width / 2 - cx * scale, y: (top + height - padY) / 2 - cy * scale },
    minZoom: Math.min(MIN_ZOOM, scale / 2),
  };
}

/** A two-finger gesture in progress */
export interface Pinch {
  dist: number; mx: number; my: number;
  // Finger spread and midpoint at touchdown — for deciding the mode.
  dist0: number; mx0: number; my0: number;
  mode: 'pending' | 'rotate' | 'zoom';
  // Twist tracking: finger-line angle last frame, total twist so far, and
  // the part of it eaten by the ROTATE_START_DEG dead zone.
  lastAngle: number; twist: number; twistOffset: number;
  // Rotation at gesture start and the pivot (drawing's centre, stage coords)
  // it turns around — fixed for the whole gesture so the drawing stays put.
  rot0: Rotation; pivot: Pt;
}

const fingers = (a: Pt, b: Pt) => ({
  dist: Math.hypot(a.x - b.x, a.y - b.y),
  mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2,
  angle: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI,
});

/** Two fingers down (canvas-relative), turning around `pivot` */
export function startPinch(a: Pt, b: Pt, rotation: Rotation, pivot: Pt): Pinch {
  const f = fingers(a, b);
  return {
    dist: f.dist, mx: f.mx, my: f.my, dist0: f.dist, mx0: f.mx, my0: f.my,
    mode: 'pending', lastAngle: f.angle, twist: 0, twistOffset: 0, rot0: rotation, pivot,
  };
}

/**
 * The fingers moved: the gesture's next state, and either the drawing's new
 * rotation or a zoom (ratio around the midpoint, plus the midpoint's travel).
 */
export function movePinch(p: Pinch, a: Pt, b: Pt): {
  pinch: Pinch;
  rotation?: Rotation;
  zoom?: { ratio: number; mx: number; my: number; dx: number; dy: number };
} {
  const f = fingers(a, b);
  // Accumulate the twist frame by frame (so it can go past ±180°).
  const twist = p.twist + normDeg(f.angle - p.lastAngle);
  let { mode, twistOffset } = p;
  if (mode === 'pending') {
    const spread = f.dist / p.dist0;
    if (Math.abs(twist) > ROTATE_START_DEG) {
      mode = 'rotate';
      // Measure from the dead zone's edge so the drawing doesn't jump.
      twistOffset = Math.sign(twist) * ROTATE_START_DEG;
    } else if (spread > ZOOM_START_RATIO || spread < 1 / ZOOM_START_RATIO || Math.hypot(f.mx - p.mx0, f.my - p.my0) > PAN_START_PX) {
      mode = 'zoom';
    }
  }
  const pinch: Pinch = { ...p, dist: f.dist, mx: f.mx, my: f.my, mode, lastAngle: f.angle, twist, twistOffset };

  if (mode === 'rotate') {
    const { rot0, pivot } = p;
    let target = rot0.angle + twist - twistOffset;
    const square = Math.round(target / 90) * 90;
    if (Math.abs(target - square) < ROTATE_SNAP_DEG) target = square;
    // Re-pivot: R(Δ)·(t0 − c) + c keeps the pivot (drawing centre) fixed.
    const t = rotatePt({ x: rot0.x - pivot.x, y: rot0.y - pivot.y }, target - rot0.angle);
    return { pinch, rotation: { angle: normDeg(target), x: t.x + pivot.x, y: t.y + pivot.y } };
  }
  // Applied per frame from the previous one — skipped on the frame the mode
  // locks in, so the movement spent deciding isn't applied as a jump.
  if (mode === 'zoom' && p.mode === 'zoom') {
    return { pinch, zoom: { ratio: f.dist / p.dist, mx: f.mx, my: f.my, dx: f.mx - p.mx, dy: f.my - p.my } };
  }
  return { pinch };
}
