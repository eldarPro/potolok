// Undo/redo of whole snapshots (a room before each change). Pure: the hook in
// components/useUndoHistory.ts keeps the state.

export interface UndoHistory<T> { undo: T[]; redo: T[] }

/** Steps kept back (plus the newest one) */
export const UNDO_LIMIT = 30;

export const emptyHistory = <T>(): UndoHistory<T> => ({ undo: [], redo: [] });

/** A change is about to happen: keep what was there before; redo is gone */
export const record = <T>(h: UndoHistory<T>, before: T): UndoHistory<T> =>
  ({ undo: [...h.undo.slice(-UNDO_LIMIT), before], redo: [] });

/** One step back from `current`: the snapshot to show, or null when there is none */
export function stepBack<T>(h: UndoHistory<T>, current: T): { history: UndoHistory<T>; to: T } | null {
  if (h.undo.length === 0) return null;
  return { history: { undo: h.undo.slice(0, -1), redo: [...h.redo, current] }, to: h.undo[h.undo.length - 1] };
}

/** One step forward from `current`: the snapshot to show, or null when there is none */
export function stepForward<T>(h: UndoHistory<T>, current: T): { history: UndoHistory<T>; to: T } | null {
  if (h.redo.length === 0) return null;
  return { history: { undo: [...h.undo, current], redo: h.redo.slice(0, -1) }, to: h.redo[h.redo.length - 1] };
}
