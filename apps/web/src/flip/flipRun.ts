import { planFlip, type FlipPlan, type Offset } from './flipPlan';
import { holdGhost, releaseHeld } from './flipHold';
import { enter, fadeGhost, glide, mountGhost, stopFlips, type GhostSpot } from './flipPlay';
import { layerFor, readFrame, type FlipSnapshot, type FrameRead } from './flipRead';

function dropGhosts(before: FlipSnapshot, keys: readonly string[]): void {
  for (const key of keys) before.ghostElements.get(key)?.remove();
}

interface Spotting {
  frame: HTMLElement;
  before: FlipSnapshot;
  after: FrameRead;
  plan: FlipPlan;
  // Over everything and clipped by no box: with reduced motion a box snaps to its new size and a
  // row to its new place, which would hide a copy left in the box.
  onTop: boolean;
}

// Read before any animation starts: a started one moves what it is measured against.
function ghostSpots({ frame, before, after, plan, onTop }: Spotting): GhostSpot[] {
  const spots: GhostSpot[] = [];
  for (const leave of plan.leaves) {
    const copy = before.clones.get(leave.key);
    const kept = leave.place.box && after.elements.has(leave.place.box) ? leave.place.box : null;
    const box = onTop ? null : kept;
    const layer = layerFor(frame, after.elements, box);
    if (!copy || !layer) continue;

    const rect = layer.getBoundingClientRect();
    const shift: Offset = (box && plan.shifts.get(box)) || { dx: 0, dy: 0 };
    const origin = { dx: rect.left + shift.dx, dy: rect.top + shift.dy };
    spots.push({ leave, copy, layer, origin, onTop });
  }

  return spots;
}

export interface FlipOptions {
  reduced: boolean;
  // The frame waits for what replaces what left (a search on its way): copies hold until then.
  hold: boolean;
}

// Runs once React has changed the frame and before the browser paints it, so no frame ever shows
// the new layout without its motion: everything starts from where `before` saw it.
export function flipFrame(frame: HTMLElement, before: FlipSnapshot, options: FlipOptions): void {
  stopFlips(frame);
  const after = readFrame(frame);
  const plan = planFlip(before, after, options.reduced);

  dropGhosts(before, plan.dropGhosts);
  if (!options.hold) releaseHeld(frame);
  const spotting = { frame, before, after, plan, onTop: options.reduced };
  const ghosts = ghostSpots(spotting).map((spot) => ({
    ghost: mountGhost(spot),
    from: spot.leave.place.opacity,
  }));

  for (const move of plan.glides) {
    const rest = after.places.get(move.key);
    if (rest) glide(after.elements.get(move.key), move, rest);
  }

  for (const arrival of plan.enters) {
    const rest = after.places.get(arrival.key);
    if (rest) enter(after.elements.get(arrival.key), arrival, rest);
  }

  for (const { ghost, from } of ghosts) {
    if (options.hold) holdGhost(ghost, from);
    else fadeGhost(ghost, from);
  }
}
