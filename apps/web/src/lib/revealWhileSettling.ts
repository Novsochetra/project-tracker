import { prefersReducedMotionNow } from './media';
import { scrollParent } from './scrollParent';

export interface Edges {
  top: number;
  bottom: number;
}

// Long enough for what moves right after a card shows: its sheet's rise, its fade and the list
// refetched after the create. As long as a sent comment is followed (keepFieldInSight).
const FOLLOW_MS = 1000;
// A smooth scroll sends a scroll event each frame; this long without one, it is over.
const REST_MS = 150;
const TAKE_OVER = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;
// Sub-pixel layout can leave a card a fraction of a pixel past an edge it was scrolled to.
const ROUNDING = 1;

export const isWhollyIn = (box: Edges, view: Edges): boolean =>
  box.top >= view.top - ROUNDING && box.bottom <= view.bottom + ROUNDING;

const viewOf = (scroller: HTMLElement): Edges => {
  const rect = scroller.getBoundingClientRect();

  return { top: Math.max(0, rect.top), bottom: Math.min(window.innerHeight, rect.bottom) };
};

const scrollIn = (element: HTMLElement) =>
  element.scrollIntoView?.({
    block: 'nearest',
    behavior: prefersReducedMotionNow() ? 'instant' : 'smooth',
  });

// Brings what just showed into view, and back again for a second whenever its surroundings settle
// with part of it out of sight: what lies above it can still grow after the first scroll (the list
// over a new token card, refetched with tokens made on other computers), and a smooth scroll can
// end short of it (PT-293). A touch, wheel or key in the scroller ends it: the person has taken over.
export function revealWhileSettling(element: HTMLElement): () => void {
  scrollIn(element);
  const scroller = scrollParent(element);
  if (!scroller || typeof ResizeObserver === 'undefined') return () => undefined;

  let rest: number | undefined;
  const check = () => {
    if (!isWhollyIn(element.getBoundingClientRect(), viewOf(scroller))) scrollIn(element);
  };

  const later = () => {
    window.clearTimeout(rest);
    rest = window.setTimeout(check, REST_MS);
  };

  const observer = new ResizeObserver(later);
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    observer.observe(node);
    if (node === scroller) break;
  }

  const stop = () => {
    window.clearTimeout(rest);
    window.clearTimeout(deadline);
    observer.disconnect();
    scroller.removeEventListener('scroll', later);
    TAKE_OVER.forEach((type) => scroller.removeEventListener(type, stop, true));
  };

  const deadline = window.setTimeout(stop, FOLLOW_MS);
  scroller.addEventListener('scroll', later, { passive: true });
  TAKE_OVER.forEach((type) =>
    scroller.addEventListener(type, stop, { capture: true, passive: true }),
  );

  return stop;
}
