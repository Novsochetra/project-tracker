import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { DURATION } from '../../../design/motion';
import { prefersReducedMotionNow } from '../../../lib/media';
import { finishListMotion, listMotions } from './listMotion';

export type KeptRows = ReadonlySet<string> | null;

// Should an animation never report its end (a hidden tab can hold its timeline back).
const SETTLE_LIMIT_MS = DURATION.base * 4;

export interface Settling {
  // The rows shown at a drop: drawn through its settle, so one the move puts behind a collapsed
  // group's Show more folds away instead of vanishing.
  kept: KeptRows;
  // From the settle until what it started has finished: the list's changes glide meanwhile.
  active: boolean;
  keep: (rows: Iterable<string>) => void;
  settled: () => void;
  clear: () => void;
}

export function useSettling(groups: RefObject<HTMLElement | null>): Settling {
  const [kept, setKept] = useState<KeptRows>(null);
  const [active, setActive] = useState(false);
  const round = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const end = useCallback((id: number) => {
    if (id !== round.current) return;

    window.clearTimeout(timer.current);
    setKept(null);
    setActive(false);
  }, []);

  // A new press: what still moves jumps to its end, so its drag measures the list at rest.
  const clear = useCallback(() => {
    finishListMotion(groups.current);
    round.current += 1;
    end(round.current);
  }, [end, groups]);

  // The kept rows go once what the settle started has finished (they have folded away by then).
  const settled = useCallback(() => {
    round.current += 1;
    const id = round.current;
    setActive(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => end(id), SETTLE_LIMIT_MS);
    const motions = listMotions(groups.current).map((animation) => animation.finished);
    void Promise.allSettled(motions).then(() => end(id));
  }, [end, groups]);

  const keep = useCallback((rows: Iterable<string>) => {
    if (!prefersReducedMotionNow()) setKept(new Set(rows));
  }, []);

  return { kept, active, keep, settled, clear };
}
