import { useGesture } from '@use-gesture/react';
import { useMotionValue, type MotionValue } from 'motion/react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { spring, type Stop } from '../../../gestures/animation';
import { usePrefersReducedMotion } from '../../../lib/media';
import type { Box, Point } from './geometry';
import {
  fitView,
  openingView,
  reveal,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomAt,
  zoomAtCenter,
  type Size,
  type View,
} from './view';

export interface CanvasView {
  x: MotionValue<number>;
  y: MotionValue<number>;
  zoom: MotionValue<number>;
  zoomShown: number;
  current: () => View;
  toPoint: (clientX: number, clientY: number) => Point;
  fit: () => void;
  zoomTo: (zoom: number) => void;
  show: (box: Box) => void;
}

// jsdom and a sheet still on its way have no size yet; the wide sheet's usual one stands in.
const FALLBACK: Size = { width: 900, height: 560 };

// Cards, arrows and their chips take their own presses; only the background pans.
const onItem = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('[data-canvas-item]') !== null;

function useViewValues() {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const zoom = useMotionValue(1);
  const [zoomShown, setZoomShown] = useState(1);
  const reducedMotion = usePrefersReducedMotion();
  const stops = useRef<Stop[]>([]);

  const current = (): View => ({ x: x.get(), y: y.get(), zoom: zoom.get() });
  // Fit and the zoom buttons glide there; a finger's pan and pinch follow it at once.
  const set = (view: View, animated = false) => {
    stops.current.forEach((stop) => stop());
    setZoomShown(view.zoom);
    if (!animated || reducedMotion) {
      x.set(view.x);
      y.set(view.y);
      zoom.set(view.zoom);
      return;
    }

    const settings = { visualDuration: 0.4, bounce: 0, restDelta: 0.001 };
    stops.current = [
      spring(x, view.x, settings),
      spring(y, view.y, settings),
      spring(zoom, view.zoom, settings),
    ];
  };

  return { x, y, zoom, zoomShown, current, set };
}

export function useCanvasView(
  viewportRef: RefObject<HTMLDivElement | null>,
  boxes: () => Box[],
): CanvasView {
  const values = useViewValues();
  const { x, y, zoom, current, set } = values;

  const size = (): Size => {
    const viewport = viewportRef.current;
    if (!viewport?.clientWidth) return FALLBACK;

    return { width: viewport.clientWidth, height: viewport.clientHeight };
  };

  const toPoint = (clientX: number, clientY: number): Point => {
    const rect = viewportRef.current?.getBoundingClientRect();

    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  };

  useGesture(
    {
      onDrag: ({ first, event, delta: [dx, dy], cancel, tap }) => {
        if (first && onItem(event.target)) {
          cancel();
          return;
        }

        if (tap) return;

        x.set(x.get() + dx);
        y.set(y.get() + dy);
      },
      onPinch: ({ offset: [scale], origin: [originX, originY] }) =>
        set(zoomAt(current(), scale, toPoint(originX, originY))),
      onWheel: ({ event, delta: [dx, dy], ctrlKey }) => {
        if (ctrlKey) return;
        event.preventDefault();
        x.set(x.get() - dx);
        y.set(y.get() - dy);
      },
    },
    {
      target: viewportRef,
      eventOptions: { passive: false },
      drag: { filterTaps: true, pointer: { capture: false, keys: false } },
      // Fingers pinch through touch events: pinching on pointer events would capture every mouse
      // press on the canvas, and a trackpad's pinch comes as a Ctrl+wheel either way.
      pinch: {
        scaleBounds: { min: ZOOM_MIN, max: ZOOM_MAX },
        from: () => [zoom.get(), 0],
        pointer: { touch: true },
      },
    },
  );

  // The graph is framed once, as the canvas first shows.
  const framed = useRef(false);
  useLayoutEffect(() => {
    if (framed.current) return;

    framed.current = true;
    set(openingView(boxes(), size()));
  });

  return {
    x,
    y,
    zoom,
    zoomShown: values.zoomShown,
    current,
    toPoint,
    fit: () => set(fitView(boxes(), size()), true),
    zoomTo: (next) => set(zoomAtCenter(current(), next, size()), true),
    show: (box) => set(reveal(current(), box, size()), true),
  };
}
