import { useCallback, useEffect, useRef, useState } from 'react';
import { Point, tessellateRoom } from '../lib/geometry';
import {
  Viewport, Rotation, NO_ROTATION, MIN_ZOOM, Pinch,
  rotatePt, rotated, zoomAround, fitViewport, startPinch, movePinch,
} from '../lib/canvasView';

/** Height of the toolbar over the drawing, plus a gap */
export const TOOLBAR_H = 88;

/**
 * How the drawing sits on the canvas: pan/zoom, its rotation, fitting it to
 * the screen and the gestures that move it. Points in and out are in world
 * (room) coordinates; screen points are canvas-relative px.
 */
export function useCanvasView(width: number, height: number, hideTools: boolean) {
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 1 });
  const minZoomRef = useRef(MIN_ZOOM);
  // Rotation of the drawing only — the grid lives outside the rotated group and stays put
  const [rotation, setRotation] = useState<Rotation>(NO_ROTATION);
  const rotationRef = useRef(rotation);
  rotationRef.current = rotation;
  /** the two-finger gesture in progress, if any */
  const pinchRef = useRef<Pinch | null>(null);

  // Current viewport for the fit animation, which starts from wherever the user left it
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const fitAnim = useRef<number | null>(null);
  useEffect(() => () => { if (fitAnim.current !== null) cancelAnimationFrame(fitAnim.current); }, []);

  /** Glide to a view; already there — a short shrink-and-back pulse, so the tap visibly did something */
  const animateTo = useCallback((to: Viewport) => {
    if (fitAnim.current !== null) cancelAnimationFrame(fitAnim.current);
    const from = viewportRef.current;
    const settled = Math.abs(from.x - to.x) < 2 && Math.abs(from.y - to.y) < 2
      && Math.abs(from.scale - to.scale) / to.scale < 0.01;
    const dur = settled ? 320 : 280;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      if (settled) {
        // zoom out by 6% around the screen centre and back
        const z = 1 - 0.06 * Math.sin(Math.PI * k);
        setViewport({ scale: to.scale * z, x: width / 2 - (width / 2 - to.x) * z, y: height / 2 - (height / 2 - to.y) * z });
      } else {
        const e = 1 - Math.pow(1 - k, 3);
        setViewport({
          scale: from.scale + (to.scale - from.scale) * e,
          x: from.x + (to.x - from.x) * e,
          y: from.y + (to.y - from.y) * e,
        });
      }
      fitAnim.current = k < 1 ? requestAnimationFrame(step) : null;
      if (k >= 1) setViewport(to);
    };
    fitAnim.current = requestAnimationFrame(step);
  }, [width, height]);

  /** Fit the outline on screen (below the toolbar unless it's hidden) */
  const fitView = useCallback((pts: Point[], animate = false) => {
    if (pts.length === 0) return;
    // Arced walls bow past their corners, so frame the sampled outline, not just the vertices.
    const shown = rotated(tessellateRoom(pts, true), rotationRef.current);
    const { to, minZoom } = fitViewport(shown, width, height, hideTools ? 0 : TOOLBAR_H);
    minZoomRef.current = minZoom;
    if (animate) animateTo(to);
    else setViewport(to);
  }, [width, height, hideTools, animateTo]);

  /** Back to the plain view: no zoom, no pan */
  const resetZoom = useCallback(() => {
    minZoomRef.current = MIN_ZOOM;
    setViewport({ x: 0, y: 0, scale: 1 });
  }, []);

  const resetRotation = useCallback(() => {
    rotationRef.current = NO_ROTATION;
    setRotation(NO_ROTATION);
  }, []);

  // Screen px → world, undoing both the viewport pan/zoom and the drawing's rotation
  const screenToWorld = (sx: number, sy: number): Point => {
    const stageX = (sx - viewport.x) / viewport.scale;
    const stageY = (sy - viewport.y) / viewport.scale;
    return rotatePt({ x: stageX - rotation.x, y: stageY - rotation.y }, -rotation.angle);
  };

  const worldToScreen = (p: Point): Point => {
    const q = rotatePt(p, rotation.angle);
    return {
      x: (q.x + rotation.x) * viewport.scale + viewport.x,
      y: (q.y + rotation.y) * viewport.scale + viewport.y,
    };
  };

  // One screen pixel in drawing units: marks, strokes and text are sized in
  // screen px times this, so they look the same at any zoom.
  const px = 1 / viewport.scale;
  const toStage = (p: Point): Point => ({ x: (p.x - viewport.x) * px, y: (p.y - viewport.y) * px });

  const panBy = (dx: number, dy: number) => setViewport(v => ({ ...v, x: v.x + dx, y: v.y + dy }));

  /** Mouse wheel over (mx, my): one notch in or out */
  const wheelZoom = (mx: number, my: number, deltaY: number) =>
    setViewport(v => zoomAround(v, mx, my, deltaY < 0 ? 1.1 : 1 / 1.1, minZoomRef.current));

  /** Two fingers down (canvas-relative); the drawing turns around its own centre */
  const beginPinch = (a: Point, b: Point, drawn: Point[]) => {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    // with nothing drawn yet, fall back to the fingers
    let pivot: Point = { x: (mx - viewport.x) / viewport.scale, y: (my - viewport.y) / viewport.scale };
    if (drawn.length > 0) {
      const shown = rotated(drawn, rotation);
      const xs = shown.map(p => p.x), ys = shown.map(p => p.y);
      pivot = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    }
    pinchRef.current = startPinch(a, b, rotation, pivot);
  };

  /** The fingers moved: twist rotates the drawing, or pinch zooms (anchored to the midpoint) and pans */
  const updatePinch = (a: Point, b: Point) => {
    if (!pinchRef.current) return;
    const step = movePinch(pinchRef.current, a, b);
    pinchRef.current = step.pinch;
    if (step.rotation) setRotation(step.rotation);
    const z = step.zoom;
    if (z) setViewport(v => zoomAround(v, z.mx, z.my, z.ratio, minZoomRef.current, z.dx, z.dy));
  };

  const endPinch = () => { pinchRef.current = null; };

  return {
    viewport, viewportRef, rotation, px, pinchRef,
    screenToWorld, worldToScreen, toStage,
    fitView, animateTo, resetZoom, resetRotation,
    panBy, wheelZoom, beginPinch, updatePinch, endPinch,
  };
}
