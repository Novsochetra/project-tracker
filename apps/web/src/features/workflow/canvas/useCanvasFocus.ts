import { useRef, type FocusEvent, type RefObject, type UIEvent } from 'react';
import type { Box } from './geometry';

// A press on a card focuses it (or a field in it); that focus is the pointer's, not a key's, so it
// moves nothing. Longer than a press takes to turn into a focus.
const PRESS_FOCUS_MS = 500;

interface CanvasFocusOptions {
  viewportRef: RefObject<HTMLDivElement | null>;
  boxOfStep: (stepId: string) => Box | undefined;
  boxOfChip: (arrowId: string) => Box | undefined;
  show: (box: Box) => void;
}

const closestData = (target: EventTarget, name: 'stepId' | 'arrowId'): string | undefined => {
  if (!(target instanceof HTMLElement)) return undefined;

  const attribute = name === 'stepId' ? 'data-step-id' : 'data-arrow-id';

  return target.closest<HTMLElement>(`[${attribute}]`)?.dataset[name];
};

// The canvas pans, it never scrolls: focus that lands on a card or chip out of sight (Tab, or a
// card focused after a delete) pans it into view instead of scrolling the viewport, which would
// leave the pan and every hit test off by the scroll.
export function useCanvasFocus({ viewportRef, boxOfStep, boxOfChip, show }: CanvasFocusOptions) {
  const pressedAt = useRef(Number.NEGATIVE_INFINITY);

  const focusStep = (stepId: string) => {
    const cards = viewportRef.current?.querySelectorAll<HTMLElement>('[data-step-id]') ?? [];
    Array.from(cards)
      .find((card) => card.dataset.stepId === stepId)
      ?.focus({ preventScroll: true });
  };

  const onFocus = (event: FocusEvent) => {
    if (performance.now() - pressedAt.current < PRESS_FOCUS_MS) return;

    const arrowId = closestData(event.target, 'arrowId');
    const stepId = closestData(event.target, 'stepId');
    const box = arrowId ? boxOfChip(arrowId) : stepId ? boxOfStep(stepId) : undefined;
    if (box) show(box);
  };

  return {
    focusStep,
    handlers: {
      onFocus,
      onPointerDownCapture: () => {
        pressedAt.current = performance.now();
      },
      onScroll: (event: UIEvent<HTMLElement>) => {
        event.currentTarget.scrollLeft = 0;
        event.currentTarget.scrollTop = 0;
      },
    },
  };
}
