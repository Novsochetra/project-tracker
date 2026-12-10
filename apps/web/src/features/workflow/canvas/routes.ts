import type { WorkflowDraftArrow } from '@tracker/shared';
import { arrowRoute, isLoop, selfRoute, type Box, type Route, type Slot } from './geometry';

export interface RoutedArrow {
  arrow: WorkflowDraftArrow;
  route: Route;
}

interface Placed {
  arrow: WorkflowDraftArrow;
  from: Box;
  to: Box;
}

// Forward arrows between the same two steps share their ends, so each takes a place in the fan.
export function arrowSlots(arrows: readonly WorkflowDraftArrow[]): Map<string, Slot> {
  const groups = new Map<string, string[]>();
  for (const arrow of arrows) {
    const key = `${arrow.fromStepId}\n${arrow.toStepId}`;
    groups.set(key, [...(groups.get(key) ?? []), arrow.id]);
  }

  const slots = new Map<string, Slot>();
  for (const ids of groups.values()) {
    ids.forEach((id, index) => slots.set(id, { index, count: ids.length }));
  }

  return slots;
}

const spanOf = ({ from, to }: Placed): [number, number] => {
  const ends = [from.x + from.width, to.x];

  return [Math.min(...ends), Math.max(...ends)];
};

const overlaps = (left: [number, number], right: [number, number]): boolean =>
  left[0] <= right[1] && right[0] <= left[1];

// Loops run under the cards; one whose stretch overlaps another's goes a lane deeper, shorter
// loops nearest the cards, so none lies on another.
export function loopLanes(loops: readonly Placed[]): Map<string, number> {
  const sorted = [...loops].sort((left, right) => {
    const [leftStart, leftEnd] = spanOf(left);
    const [rightStart, rightEnd] = spanOf(right);

    return leftEnd - leftStart - (rightEnd - rightStart);
  });
  const taken: Array<Array<[number, number]>> = [];
  const lanes = new Map<string, number>();
  for (const loop of sorted) {
    const span = spanOf(loop);
    let lane = 0;
    while (taken[lane]?.some((other) => overlaps(other, span))) lane += 1;
    taken[lane] = [...(taken[lane] ?? []), span];
    lanes.set(loop.arrow.id, lane);
  }

  return lanes;
}

export function routeArrows(
  arrows: readonly WorkflowDraftArrow[],
  boxOf: (stepId: string) => Box | undefined,
): RoutedArrow[] {
  const placed = arrows.flatMap((arrow): Placed[] => {
    const from = boxOf(arrow.fromStepId);
    const to = boxOf(arrow.toStepId);

    return from && to ? [{ arrow, from, to }] : [];
  });
  const slots = arrowSlots(arrows);
  const stays = (arrow: WorkflowDraftArrow) => arrow.fromStepId === arrow.toStepId;
  const lanes = loopLanes(
    placed.filter(({ arrow, from, to }) => !stays(arrow) && isLoop(from, to)),
  );

  return placed.map(({ arrow, from, to }) => {
    if (stays(arrow)) return { arrow, route: selfRoute(from, slots.get(arrow.id)?.index) };

    const lane = lanes.get(arrow.id);
    const slot = lane === undefined ? slots.get(arrow.id) : { index: lane, count: 1 };

    return { arrow, route: arrowRoute(from, to, slot) };
  });
}
