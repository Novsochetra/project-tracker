import { useDrag } from '@use-gesture/react';
import { animate } from 'motion/react';
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { usePrefersReducedMotion } from '../../../lib/media';
import type { DraftAction } from '../draftReducer';
import { settlePlace, type Point } from './geometry';

interface CardDragOptions {
  id: string;
  x: number;
  y: number;
  zoom: () => number;
  dispatch: Dispatch<DraftAction>;
}

// The header's own controls (status, delete) keep their presses.
const onControl = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('button, input, textarea') !== null;

// A card follows the pointer, then settles on the grid with a spring that carries the release's
// speed; reduced motion puts it there at once.
export function useCardDrag({ id, x, y, zoom, dispatch }: CardDragOptions) {
  const [dragging, setDragging] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const stops = useRef<Array<() => void>>([]);
  const stopSettling = () => stops.current.forEach((stop) => stop());
  useEffect(() => () => stops.current.forEach((stop) => stop()), []);

  const settle = (from: { x: number; y: number }, velocity: { x: number; y: number }) => {
    const to = settlePlace(from);
    if (reducedMotion) {
      dispatch({ type: 'moveStep', id, ...to });
      return;
    }

    const place = { ...from };
    const glide = (axis: 'x' | 'y') =>
      animate(from[axis], to[axis], {
        type: 'spring',
        visualDuration: 0.3,
        bounce: 0.2,
        velocity: velocity[axis],
        onUpdate: (value) => {
          place[axis] = value;
          dispatch({ type: 'moveStep', id, ...place });
        },
      });
    stops.current = [glide('x'), glide('y')].map((controls) => () => controls.stop());
  };

  const bind = useDrag(
    ({ first, last, tap, event, movement: [mx, my], velocity, direction, memo, cancel }) => {
      const start = (memo as Point | undefined) ?? { x, y };
      if (first && onControl(event.target)) {
        cancel();
        return start;
      }

      if (first) stopSettling();
      if (tap) return start;

      const scale = zoom();
      const place = { x: start.x + mx / scale, y: start.y + my / scale };
      setDragging(!last);
      if (!last) {
        dispatch({ type: 'moveStep', id, ...place });
        return start;
      }

      // use-gesture's velocity is in px/ms without a sign; motion wants canvas units per second.
      const speed = (axis: 0 | 1) => (velocity[axis] * direction[axis] * 1000) / scale;
      settle(place, { x: speed(0), y: speed(1) });

      return start;
    },
    { filterTaps: true, pointer: { capture: false, keys: false } },
  );

  return { bind, dragging };
}
