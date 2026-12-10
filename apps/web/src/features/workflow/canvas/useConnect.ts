import { useDrag } from '@use-gesture/react';
import { useState } from 'react';
import { boxAt, type Box, type Point } from './geometry';
import type { CanvasView } from './useCanvasView';
import { toCanvas } from './view';

export interface CardBox {
  id: string;
  box: Box;
}

export interface PendingArrow {
  fromId: string;
  point: Point;
  targetId: string | null;
}

interface ConnectOptions {
  view: CanvasView;
  // The cards an arrow from the step may end on.
  targets: (fromId: string) => CardBox[];
  onConnect: (fromId: string, toId: string, point: Point) => void;
}

// Dragging from a card's output handle draws an arrow that follows the pointer and snaps to the
// card under it; letting go over one asks for the arrow's action.
export function useConnect({ view, targets, onConnect }: ConnectOptions) {
  const [pending, setPending] = useState<PendingArrow | null>(null);

  const bind = useDrag(
    ({ args, last, tap, xy: [clientX, clientY] }) => {
      if (tap) return;

      const fromId = String((args as unknown[])[0]);
      const point = toCanvas(view.current(), view.toPoint(clientX, clientY));
      const target = boxAt(targets(fromId), point);
      if (!last) {
        setPending({ fromId, point, targetId: target?.id ?? null });
        return;
      }

      setPending(null);
      if (target) onConnect(fromId, target.id, point);
    },
    { filterTaps: true, pointer: { capture: false, keys: false } },
  );

  return { bind, pending };
}
