import { describe, expect, it } from 'vitest';
import { centredOnCanvas, mToPx } from './walls';

describe('centredOnCanvas', () => {
  it('scales cm to canvas px and centres the outline', () => {
    const px = centredOnCanvas([{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }], 1000, 800);
    const w = mToPx(4), h = mToPx(3);
    expect(px[0]).toEqual({ x: 500 - w / 2, y: 400 - h / 2 });
    expect(px[2]).toEqual({ x: 500 + w / 2, y: 400 + h / 2 });
  });
});
