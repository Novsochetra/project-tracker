import { DURATION, EASE } from '../../../design/motion';

// The list's own motion runs as Web Animations rather than inline styles: an animation's effect
// ends with it, or with its cancel, so no height, opacity or offset outlives the change it shows.
// (The drag's own look stays inline styles with CSS transitions; see listRows.ts.)
export const LIST_MOTION = {
  glide: 'list-glide',
  pad: 'list-pad',
  enter: 'list-enter',
  fold: 'list-fold',
  unfold: 'list-unfold',
} as const;

export type Motion = (typeof LIST_MOTION)[keyof typeof LIST_MOTION];

const MOTIONS: ReadonlySet<string> = new Set(Object.values(LIST_MOTION));

const timing = (id: Motion, fill: FillMode = 'none'): KeyframeAnimationOptions => ({
  id,
  duration: DURATION.base,
  easing: `cubic-bezier(${EASE.out.join(', ')})`,
  fill,
});

// jsdom and old browsers have no Web Animations: the change then shows at once.
function play(element: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  return typeof element.animate === 'function' ? element.animate(keyframes, options) : null;
}

const running = (element: Element, id: Motion): Animation[] =>
  typeof element.getAnimations === 'function'
    ? element.getAnimations().filter((animation) => animation.id === id)
    : [];

export function stopMotion(element: Element, id: Motion): void {
  for (const animation of running(element, id)) animation.cancel();
}

// The list's animations now running, its rows' and groups' included.
export function listMotions(container: HTMLElement | null): Animation[] {
  if (!container || typeof container.getAnimations !== 'function') return [];

  return container
    .getAnimations({ subtree: true })
    .filter((animation) => MOTIONS.has(animation.id));
}

// A row or group the change moved starts where it showed and glides into its place. The offset adds
// to whatever the element shows underneath (a row's slide), so the two never fight.
export function glideFrom(element: Element | undefined, offset: number): void {
  if (!element) return;

  stopMotion(element, LIST_MOTION.glide);
  play(
    element,
    [{ transform: `translate3d(0, ${offset}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
    { ...timing(LIST_MOTION.glide), composite: 'add' },
  );
}

// What follows a group's rows (Show more) starts where it showed and glides up to the rows, its
// padding growing the card for the while, so the card shrinks with it.
export function padFrom(end: Element, offset: number): void {
  stopMotion(end, LIST_MOTION.pad);
  play(end, [{ paddingTop: `${offset}px` }, { paddingTop: '0px' }], {
    ...timing(LIST_MOTION.pad),
    composite: 'add',
  });
}

// A row new to the list fades in where it lands. `scale` leaves the row's slide (its transform)
// alone.
export function enter(element: Element): void {
  play(
    element,
    [
      { opacity: 0, scale: '0.96' },
      { opacity: 1, scale: '1' },
    ],
    timing(LIST_MOTION.enter),
  );
}

// A row a collapsed group now hides folds away under its Show more, and stays folded until it
// is gone or shown again (the caller cancels it then).
export function foldAway(element: HTMLElement): Animation | null {
  const height = `${element.getBoundingClientRect().height}px`;

  return play(
    element,
    [
      { height, opacity: 1, overflow: 'hidden' },
      { height: '0px', opacity: 0, overflow: 'hidden' },
    ],
    timing(LIST_MOTION.fold, 'forwards'),
  );
}

// A row a group shows again unfolds into its place.
export function unfold(element: HTMLElement, height: number): void {
  play(
    element,
    [
      { height: '0px', opacity: 0, overflow: 'hidden' },
      { height: `${height}px`, opacity: 1, overflow: 'hidden' },
    ],
    timing(LIST_MOTION.unfold),
  );
}

export const isUnfolding = (element: Element): boolean =>
  running(element, LIST_MOTION.unfold).length > 0;

// Jumps every list animation to its end, for the list to be read at rest.
export function finishListMotion(container: HTMLElement | null): void {
  for (const animation of listMotions(container)) animation.finish();
}

// The list read with the given animations at their end, which then go on from where they were:
// glides and entrances move nothing in layout, so it reads where things rest.
export function readAtRest<T>(
  container: HTMLElement,
  read: () => T,
  motions: readonly Motion[] = [LIST_MOTION.glide, LIST_MOTION.enter],
): T {
  const parked = listMotions(container)
    .filter((animation) => (motions as readonly string[]).includes(animation.id))
    .map((animation) => ({ animation, time: animation.currentTime }));
  for (const { animation } of parked) animation.currentTime = DURATION.base;
  const result = read();
  for (const { animation, time } of parked) animation.currentTime = time;

  return result;
}
