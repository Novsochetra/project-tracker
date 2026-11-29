import { prefersReducedMotionNow } from './media';
import { scrollParent } from './scrollParent';

export interface Edges {
  top: number;
  bottom: number;
}

// Long enough for what moves once its surroundings have their data: the sheet's rise, the card's
// fade, the rows the data brings. As long as a sent comment is followed (keepFieldInSight).
const FOLLOW_MS = 1000;
// For a refetch that never settles: about as long as people keep their eyes on a tap with nothing
// else happening (PUSH_WAIT_LIMIT_MS is 10 s).
const WAIT_LIMIT_MS = 8000;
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

export interface Reveal {
  // What lies around it has its data now; the follow ends FOLLOW_MS later.
  settle: () => void;
  stop: () => void;
}

const NOTHING_TO_FOLLOW: Reveal = { settle: () => undefined, stop: () => undefined };

// Brings what just showed into view, and back again whenever its surroundings settle with part of
// it out of sight: what lies above it can still grow after the first scroll (the list over a new
// token card, refetched with tokens made on other computers, on a slow network seconds later),
// and a smooth scroll can end short of it (PT-293). It follows for FOLLOW_MS, or while `waiting`
// until settle() and FOLLOW_MS more, waiting at most WAIT_LIMIT_MS. A touch, wheel or key in the
// scroller ends it: the person has taken over.
export function revealWhileSettling(element: HTMLElement, waiting = false): Reveal {
  scrollIn(element);
  const scroller = scrollParent(element);
  if (!scroller || typeof ResizeObserver === 'undefined') return NOTHING_TO_FOLLOW;

  return follow(element, scroller, waiting ? WAIT_LIMIT_MS : FOLLOW_MS);
}

// How much of the box lies outside the view.
export const hiddenPart = (box: Edges, view: Edges): number =>
  Math.max(0, view.top - box.top) + Math.max(0, box.bottom - view.bottom);

// Scrolls come to rest REST_MS after the last one. Until then a scroll is the follow's own, or
// follows from a size change; once at rest, a scroll that hides more of it is someone else's,
// such as VoiceOver moving through the sheet or a scrollbar drag, and ends the follow.
function follow(element: HTMLElement, scroller: HTMLElement, limit: number): Reveal {
  let rest: number | undefined;
  let moving = true;
  let stopped = false;
  let hidden = 0;
  let triedAt: number | null = null;
  const hiddenNow = () => hiddenPart(element.getBoundingClientRect(), viewOf(scroller));
  const later = () => {
    window.clearTimeout(rest);
    rest = window.setTimeout(check, REST_MS);
  };

  // A box taller than the view can't come wholly in, and a scroll that brought none of it nearer
  // can do no better: scrolling it again would only fight the person.
  const check = () => {
    rest = undefined;
    moving = false;
    const box = element.getBoundingClientRect();
    const view = viewOf(scroller);
    const before = triedAt;
    hidden = hiddenPart(box, view);
    triedAt = null;
    if (hidden <= ROUNDING || (before !== null && hidden >= before - ROUNDING)) return;

    if (box.bottom - box.top > view.bottom - view.top) {
      end();
      return;
    }

    moving = true;
    triedAt = hidden;
    scrollIn(element);
    later();
  };

  const onScroll = () => {
    if (moving || rest !== undefined) later();
    else if (hiddenNow() > hidden + ROUNDING) end();
  };

  const observer = new ResizeObserver(() => {
    moving = true;
    triedAt = null;
    later();
  });
  for (let node: HTMLElement | null = element; node; node = node.parentElement) {
    observer.observe(node);
    if (node === scroller) break;
  }

  const end = () => {
    stopped = true;
    window.clearTimeout(rest);
    window.clearTimeout(deadline);
    observer.disconnect();
    scroller.removeEventListener('scroll', onScroll);
    TAKE_OVER.forEach((type) => scroller.removeEventListener(type, end, true));
  };

  let deadline = window.setTimeout(end, limit);
  scroller.addEventListener('scroll', onScroll, { passive: true });
  TAKE_OVER.forEach((type) =>
    scroller.addEventListener(type, end, { capture: true, passive: true }),
  );
  later();

  return {
    settle: () => {
      if (stopped) return;

      window.clearTimeout(deadline);
      deadline = window.setTimeout(end, FOLLOW_MS);
    },

    stop: end,
  };
}
