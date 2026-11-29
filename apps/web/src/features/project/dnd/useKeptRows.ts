import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { DURATION } from '../../../design/motion';
import { prefersReducedMotionNow } from '../../../lib/media';
import { finishSettle } from './listSettle';

export type KeptRows = ReadonlySet<string> | null;

// The rows shown at a drop stay drawn through its settle, so one the move puts behind a collapsed
// group's Show more folds away instead of vanishing; reduced motion lets it go at once. The next
// press ends a settle still running, so its drag measures the rows at rest.
export function useKeptRows(groups: RefObject<HTMLElement | null>) {
  const [rows, setRows] = useState<KeptRows>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const clear = useCallback(() => {
    window.clearTimeout(timer.current);
    finishSettle(groups.current);
    setRows(null);
  }, [groups]);

  const settled = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(clear, DURATION.base);
  }, [clear]);

  const keep = useCallback((shown: ReadonlyMap<string, unknown>) => {
    if (!prefersReducedMotionNow()) setRows(new Set(shown.keys()));
  }, []);

  return { rows, keep, settled, clear };
}
