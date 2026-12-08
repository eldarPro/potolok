import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM, NO_ROTATION, ROTATE_START_DEG, fitViewport, movePinch, normDeg, rotated, startPinch, zoomAround,
} from './canvasView';

describe('zoomAround', () => {
  it('keeps the point under the cursor in place', () => {
    const v = zoomAround({ x: 0, y: 0, scale: 1 }, 100, 50, 2, 0.2);
    expect(v).toEqual({ scale: 2, x: -100, y: -50 });
    // the world point that was under (100, 50) is still there
    expect((100 - v.x) / v.scale).toBe(100);
  });
  it('stops at the zoom limits', () => {
    expect(zoomAround({ x: 0, y: 0, scale: 15 }, 0, 0, 2, 0.2).scale).toBe(MAX_ZOOM);
    expect(zoomAround({ x: 0, y: 0, scale: 0.3 }, 0, 0, 0.5, 0.2).scale).toBe(0.2);
  });
});

describe('fitViewport', () => {
  it('centres the outline below the top inset', () => {
    const { to, minZoom } = fitViewport([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }], 800, 600, 88);
    // width-bound: (800 − 2·60) / 100
    expect(to.scale).toBeCloseTo(6.8);
    expect(to.x + 50 * to.scale).toBeCloseTo(400);
    expect(to.y + 25 * to.scale).toBeCloseTo((88 + 600 - 60) / 2);
    expect(minZoom).toBe(0.2);
  });
});

describe('rotation helpers', () => {
  it('normalises angles and rotates points', () => {
    expect(normDeg(270)).toBe(-90);
    expect(normDeg(-190)).toBe(170);
    const [p] = rotated([{ x: 10, y: 0 }], { angle: 90, x: 5, y: 0 });
    expect(p.x).toBeCloseTo(5);
    expect(p.y).toBeCloseTo(10);
  });
});

describe('two-finger gesture', () => {
  const pivot = { x: 0, y: 0 };
  it('waits until one movement clears its threshold', () => {
    const p = startPinch({ x: 0, y: 0 }, { x: 100, y: 0 }, NO_ROTATION, pivot);
    const step = movePinch(p, { x: 0, y: 0 }, { x: 102, y: 0 });
    expect(step.pinch.mode).toBe('pending');
    expect(step.zoom).toBeUndefined();
    expect(step.rotation).toBeUndefined();
  });
  it('a spread locks into zoom, applied from the next frame', () => {
    let p = startPinch({ x: 0, y: 0 }, { x: 100, y: 0 }, NO_ROTATION, pivot);
    const first = movePinch(p, { x: 0, y: 0 }, { x: 120, y: 0 });
    expect(first.pinch.mode).toBe('zoom');
    expect(first.zoom).toBeUndefined();
    p = first.pinch;
    const next = movePinch(p, { x: 0, y: 0 }, { x: 240, y: 0 });
    expect(next.zoom?.ratio).toBe(2);
  });
  it('a twist locks into rotation and snaps to square angles', () => {
    const p = startPinch({ x: 0, y: 0 }, { x: 100, y: 0 }, NO_ROTATION, pivot);
    const deg = (ROTATE_START_DEG + 10) * Math.PI / 180;
    const twisted = movePinch(p, { x: 0, y: 0 }, { x: 100 * Math.cos(deg), y: 100 * Math.sin(deg) });
    expect(twisted.pinch.mode).toBe('rotate');
    expect(twisted.rotation?.angle).toBeCloseTo(10);
    // near 90° it sticks to 90°
    const near = (90 + ROTATE_START_DEG + 2) * Math.PI / 180;
    let q = twisted.pinch;
    for (const a of [45, 80, 90 + ROTATE_START_DEG + 2]) {
      const r = a * Math.PI / 180;
      q = movePinch(q, { x: 0, y: 0 }, { x: 100 * Math.cos(r), y: 100 * Math.sin(r) }).pinch;
    }
    const snapped = movePinch(q, { x: 0, y: 0 }, { x: 100 * Math.cos(near), y: 100 * Math.sin(near) });
    expect(snapped.rotation?.angle).toBe(90);
  });
});
