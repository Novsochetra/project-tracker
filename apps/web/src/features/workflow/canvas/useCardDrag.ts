import { useDrag } from '@use-gesture/react';
import { animate, cancelFrame, frame, type MotionValue } from 'motion/react';
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { usePrefersReducedMotion } from '../../../lib/media';
import type { DraftAction } from '../draftReducer';
import { settlePlace, type Point } from './geometry';

interface CardDragOptions {
  id: string;
  x: number;
  y: number;
  zoom: MotionValue<number>;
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
  const stop = useRef<(() => void) | null>(null);
  const stopSettling = () => stop.current?.();
  useEffect(() => () => stop.current?.(), []);

  const settle = (from: { x: number; y: number }, velocity: { x: number; y: number }) => {
    const to = settlePlace(from);
    if (reducedMotion) {
      dispatch({ type: 'moveStep', id, ...to });
      return;
    }

    // One spring moves both axes of `place`; the card follows it once a frame, after motion has
    // written the frame's values, rather than once for each axis.
    const place = { ...from };
    const follow = () => dispatch({ type: 'moveStep', id, x: place.x, y: place.y });
    const spring = { type: 'spring' as const, visualDuration: 0.3, bounce: 0.2 };
    const controls = animate(
      place,
      { x: to.x, y: to.y },
      { ...spring, x: { ...spring, velocity: velocity.x }, y: { ...spring, velocity: velocity.y } },
    );
    frame.postRender(follow, true);

    let running = true;
    const end = () => {
      running = false;
      cancelFrame(follow);
    };

    // A new drag stops the spring where it is; only one left to finish lands on the grid.
    void controls.finished.then(() => {
      if (running) dispatch({ type: 'moveStep', id, ...to });
      end();
    });
    stop.current = () => {
      end();
      controls.stop();
    };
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

      const scale = zoom.get();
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
