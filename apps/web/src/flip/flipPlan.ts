// Where a keyed element shows, on screen: transforms and running animations included, so a change
// that lands mid-animation starts from what the person sees.
export interface Place {
  top: number;
  left: number;
  width: number;
  height: number;
  opacity: number;
  // The box it moves inside (whose glide carries it), if any.
  box: string | null;
  isBox: boolean;
}

export interface Span {
  top: number;
  bottom: number;
}

export interface FlipBefore {
  places: ReadonlyMap<string, Place>;
  ghosts: ReadonlyMap<string, Place>;
  view: Span;
}

export interface FlipAfter {
  places: ReadonlyMap<string, Place>;
  view: Span;
}

export interface Offset {
  dx: number;
  dy: number;
}

export interface Glide extends Offset {
  key: string;
  fromOpacity: number;
  fromHeight: number | null;
}

export interface Enter {
  key: string;
  fromOpacity: number;
}

export interface Leave {
  key: string;
  place: Place;
}

export interface FlipPlan {
  glides: Glide[];
  enters: Enter[];
  leaves: Leave[];
  // Boxes that glide, so what is drawn inside them can ride along.
  shifts: Map<string, Offset>;
  // Fading copies of elements that are back: the element takes over from its copy.
  dropGhosts: string[];
}

const MOVED = 0.5;
const SEEN = 0.01;

export const shows = (place: Place, view: Span): boolean =>
  place.top <= view.bottom && place.top + place.height >= view.top;

interface Origin {
  place: Place;
  ghost: boolean;
}

// Where an element showed before the change: itself, or the fading copy it left behind. One that
// was off screen has no origin: it comes in as new rather than flying in from afar.
function originOf(key: string, before: FlipBefore): Origin | null {
  const real = before.places.get(key);
  if (real && shows(real, before.view)) return { place: real, ghost: false };

  const ghost = before.ghosts.get(key);
  if (ghost && ghost.opacity > SEEN && shows(ghost, before.view))
    return { place: ghost, ghost: true };

  return null;
}

const emptyPlan = (): FlipPlan => ({
  glides: [],
  enters: [],
  leaves: [],
  shifts: new Map(),
  dropGhosts: [],
});

interface Move {
  key: string;
  from: Place;
  to: Place;
}

function glideOf({ key, from, to }: Move, shift: Offset, reduced: boolean): Glide {
  const resized = from.isBox && Math.abs(from.height - to.height) >= MOVED;

  return {
    key,
    dx: reduced ? 0 : from.left - to.left - shift.dx,
    dy: reduced ? 0 : from.top - to.top - shift.dy,
    fromOpacity: from.opacity,
    fromHeight: resized && !reduced ? from.height : null,
  };
}

const stillGlide = (glide: Glide, to: Place): boolean =>
  Math.abs(glide.dx) < MOVED &&
  Math.abs(glide.dy) < MOVED &&
  glide.fromHeight === null &&
  Math.abs(glide.fromOpacity - to.opacity) < SEEN;

const NO_SHIFT: Offset = { dx: 0, dy: 0 };

// One element that is there after the change and on screen: it glides from where it showed, or
// comes in as new.
interface Change {
  before: FlipBefore;
  reduced: boolean;
}

function planPlace(plan: FlipPlan, key: string, to: Place, { before, reduced }: Change) {
  const origin = originOf(key, before);
  if (origin?.ghost) plan.dropGhosts.push(key);
  if (!origin) {
    plan.enters.push({ key, fromOpacity: 0 });

    return;
  }

  const shift = (to.box && plan.shifts.get(to.box)) || NO_SHIFT;
  const glide = glideOf({ key, from: origin.place, to }, shift, reduced);
  if (to.isBox) plan.shifts.set(key, { dx: glide.dx, dy: glide.dy });
  if (!stillGlide(glide, to)) plan.glides.push(glide);
}

function planLeaves(plan: FlipPlan, before: FlipBefore, after: FlipAfter): void {
  for (const [key, place] of before.places) {
    const now = after.places.get(key);
    const gone = !now || !shows(now, after.view);
    // A box is never copied: what it held leaves on its own.
    if (!place.isBox && gone && shows(place, before.view)) plan.leaves.push({ key, place });
  }
}

// Boxes first, so the rows inside them know how far their box carries them.
const boxesFirst = (after: FlipAfter): [string, Place][] =>
  [...after.places].sort(([, one], [, other]) => Number(other.isBox) - Number(one.isBox));

// How each element gets from where it showed before a change to where it rests after it: kept
// ones glide (a box also resizes), new ones fade in, and the ones that went leave a copy to fade
// out where they were. Reduced motion keeps the fades only.
export function planFlip(before: FlipBefore, after: FlipAfter, reduced: boolean): FlipPlan {
  const plan = emptyPlan();
  for (const [key, to] of boxesFirst(after)) {
    if (shows(to, after.view)) planPlace(plan, key, to, { before, reduced });
  }

  planLeaves(plan, before, after);

  return plan;
}
