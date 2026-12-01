import clsx from 'clsx';
import { DURATION, EASE } from '../design/motion';
import type { Enter, Glide, Leave, Offset, Place } from './flipPlan';
import { FLIP_GHOST } from './flipRead';
import styles from './Flip.module.css';

const FLIP_GLIDE = 'flip-glide';
const FLIP_ENTER = 'flip-enter';
const FLIP_LEAVE = 'flip-leave';

const easing = `cubic-bezier(${EASE.out.join(', ')})`;

// jsdom and old browsers have no Web Animations: the change then shows at once.
export const canAnimate = (element: Element): boolean =>
  typeof element.animate === 'function' && typeof element.getAnimations === 'function';

// What still glides or fades in stops where it is; the next change starts from there. Copies
// fading out go on.
export function stopFlips(frame: HTMLElement): void {
  for (const animation of frame.getAnimations({ subtree: true })) {
    if (animation.id === FLIP_GLIDE || animation.id === FLIP_ENTER) animation.cancel();
  }
}

// Transform and opacity only, but a box's height too, so its card grows and shrinks with its rows
// (its overflow clips them).
export function glide(element: HTMLElement | undefined, move: Glide, rest: Place): void {
  if (!element) return;

  const from: Keyframe = {
    transform: `translate3d(${move.dx}px, ${move.dy}px, 0)`,
    opacity: move.fromOpacity,
  };
  const to: Keyframe = { transform: 'translate3d(0, 0, 0)', opacity: rest.opacity };
  if (move.fromHeight !== null) {
    from.height = `${move.fromHeight}px`;
    to.height = `${rest.height}px`;
  }

  element.animate([from, to], { id: FLIP_GLIDE, duration: DURATION.rise, easing });
}

export function enter(element: HTMLElement | undefined, arrival: Enter, rest: Place): void {
  element?.animate([{ opacity: arrival.fromOpacity }, { opacity: rest.opacity }], {
    id: FLIP_ENTER,
    duration: DURATION.fade,
    easing,
  });
}

export interface GhostSpot {
  leave: Leave;
  copy: HTMLElement;
  layer: HTMLElement;
  // Where the layer shows once its box's glide begins.
  origin: Offset;
  onTop: boolean;
}

function px(value: number): string {
  return `${value}px`;
}

// The copy rests at no opacity, so it never shows whole between its fade's end and its removal.
export function mountGhost({ leave, copy, layer, origin, onTop }: GhostSpot): HTMLElement {
  const ghost = document.createElement('div');
  ghost.className = clsx(styles.ghost, onTop && styles.onTop);
  ghost.setAttribute(FLIP_GHOST, leave.key);
  Object.assign(ghost.style, {
    top: px(leave.place.top - origin.dy),
    left: px(leave.place.left - origin.dx),
    width: px(leave.place.width),
    height: px(leave.place.height),
    opacity: '0',
  });
  ghost.append(copy);
  layer.append(ghost);

  return ghost;
}

export function fadeGhost(ghost: HTMLElement, from: number): void {
  const fade = ghost.animate([{ opacity: from }, { opacity: 0 }], {
    id: FLIP_LEAVE,
    duration: DURATION.fast,
    easing,
  });
  const remove = () => ghost.remove();
  fade.onfinish = remove;
  fade.oncancel = remove;
}
