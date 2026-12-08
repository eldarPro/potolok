import { useRef, useState } from 'react';
import { UndoHistory, emptyHistory, record, stepBack, stepForward } from '../lib/undoHistory';

/**
 * Undo/redo of snapshots. A gesture (dragging a corner) is one step: `beginGesture`
 * records once, and `record` is ignored until `endGesture`.
 */
export function useUndoHistory<T>() {
  const [history, setHistory] = useState<UndoHistory<T>>(emptyHistory);
  const inGesture = useRef(false);

  return {
    canUndo: history.undo.length > 0,
    canRedo: history.redo.length > 0,
    /** the snapshot undo / redo would bring back */
    nextUndo: history.undo[history.undo.length - 1] as T | undefined,
    nextRedo: history.redo[history.redo.length - 1] as T | undefined,
    inGesture: () => inGesture.current,
    record: (before: T) => { if (!inGesture.current) setHistory(h => record(h, before)); },
    beginGesture: (before: T) => {
      if (inGesture.current) return;
      setHistory(h => record(h, before));
      inGesture.current = true;
    },
    endGesture: () => { inGesture.current = false; },
    /** steps back from `current`; returns the snapshot to show, or null */
    undo: (current: T): T | null => {
      const step = stepBack(history, current);
      if (step) setHistory(step.history);
      return step?.to ?? null;
    },
    redo: (current: T): T | null => {
      const step = stepForward(history, current);
      if (step) setHistory(step.history);
      return step?.to ?? null;
    },
    reset: () => setHistory(emptyHistory()),
  };
}
