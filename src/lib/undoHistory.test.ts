import { describe, expect, it } from 'vitest';
import { UNDO_LIMIT, emptyHistory, record, stepBack, stepForward } from './undoHistory';

describe('undo history', () => {
  it('goes back and forward through recorded snapshots', () => {
    let h = record(record(emptyHistory<number>(), 1), 2); // 1 → 2 → now 3
    const back = stepBack(h, 3)!;
    expect(back.to).toBe(2);
    h = back.history;
    const back2 = stepBack(h, 2)!;
    expect(back2.to).toBe(1);
    const fwd = stepForward(back2.history, 1)!;
    expect(fwd.to).toBe(2);
    expect(fwd.history).toEqual({ undo: [1], redo: [3] });
  });

  it('has nothing to step to at the ends', () => {
    expect(stepBack(emptyHistory<number>(), 0)).toBeNull();
    expect(stepForward(emptyHistory<number>(), 0)).toBeNull();
  });

  it('a new change drops redo', () => {
    const h = stepBack(record(emptyHistory<number>(), 1), 2)!.history;
    expect(record(h, 1).redo).toEqual([]);
  });

  it('keeps a bounded number of steps', () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < 100; i++) h = record(h, i);
    expect(h.undo).toHaveLength(UNDO_LIMIT + 1);
    expect(h.undo[h.undo.length - 1]).toBe(99);
  });
});
