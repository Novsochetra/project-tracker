import type { DropTarget } from '@tracker/shared';
import type { RefObject } from 'react';
import { isPhoneNow, prefersReducedMotionNow } from '../../../lib/media';
import { moveRow } from '../../projects/reorder/reorderRows';
import { autoScrollStep, scrollAlong } from './autoScroll';
import { dropTargetAt, sameTarget } from './dropTarget';
import { holdSource, measureList, showPlacement, stillList } from './listRows';
import type { MeasuredList } from './listRows';
import {
  glideOffsets,
  groupsAt,
  listPlacement,
  NO_PLACEMENT,
  placedGroups,
  placedInGroups,
  shownShift,
  type Placement,
} from './listShift';
import type { TicketDragEnvironment } from './useTicketDrag';

export interface ListElements {
  groups: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
}

export interface ListDragSession {
  env: TicketDragEnvironment;
  // After the drag's first render, which shows the empty groups' drop zones.
  measure: () => void;
  // After a render that changed the list under the drag, such as a live update.
  remeasure: () => void;
}

// Rows that moved within their group as the list changed glide from where they showed, and the
// rest of the new look shows at once.
function glideRows(measured: MeasuredList, placement: Placement, offsets: Map<string, number>) {
  const shiftOf = (id: string) => placement.shifts.get(id) ?? 0;
  for (const [id, offset] of offsets) moveRow(measured.rows.get(id), shiftOf(id) + offset);

  return () => {
    for (const id of offsets.keys()) moveRow(measured.rows.get(id), shiftOf(id));
  };
}

// Where the rows showed within their groups: from the measurements taken before the list changed,
// as the new rows are already drawn, and for a slide still running, where it has got to.
function shownBefore(measured: MeasuredList, ticketId: string, placement: Placement) {
  const before = placedInGroups(measured.groups, ticketId, placement, measured.step);
  for (const [id, shown] of before) {
    const row = measured.rows.get(id);
    const given = placement.shifts.get(id) ?? 0;
    const lag = row?.isConnected ? shownShift(getComputedStyle(row).transform, given) - given : 0;
    before.set(id, { ...shown, top: shown.top + lag });
  }

  return before;
}

// Rows are measured when the drag starts, and again only when the list changes under it. Each
// frame reads only where the list is (it scrolls) and writes transforms, so the rows slide aside to
// open the gap where the ticket lands; only crossing into another group folds its row away and
// grows that group, which the measurements account for.
export function listDrag(
  { groups, scroller }: ListElements,
  ticketId: string,
  onEnd: (target: DropTarget | null) => void,
): ListDragSession {
  let measured: MeasuredList | null = null;
  let shownTarget: DropTarget | null = null;
  let placement: Placement = NO_PLACEMENT;

  const follow = (target: DropTarget | null): void => {
    if (!measured || sameTarget(target, shownTarget)) return;

    shownTarget = target;
    placement = listPlacement(measured.shiftGroups, ticketId, target, measured.step);
    showPlacement(measured, ticketId, placement);
  };

  const NOT_ASKED = { y: NaN, offset: NaN, target: null as DropTarget | null };
  let asked = NOT_ASKED;
  let pointerY: number | null = null;

  // A group that grows or shrinks moves the rows under a still pointer, so the target stays what
  // the list shows until the pointer or the list moves: a drop lands where the gap is.
  const targetAt = (y: number): DropTarget | null => {
    const container = groups.current;
    if (!measured || !container) return null;

    const offset = container.getBoundingClientRect().top;
    if (y === asked.y && offset === asked.offset) return asked.target;

    const placed = placedGroups(measured.groups, ticketId, placement, measured.step);
    asked = { y, offset, target: dropTargetAt(groupsAt(placed, offset), y, ticketId) };

    return asked.target;
  };

  const env: TicketDragEnvironment = {
    targetAt: (point) => {
      pointerY = point.y;

      return targetAt(point.y);
    },
    autoScroll: (point) =>
      scrollAlong(scroller.current, 'y', autoScrollStep(point.y, window.innerHeight, isPhoneNow())),
    follow,
    end: onEnd,
  };

  const measure = (): void => {
    const container = groups.current;
    if (measured || !container) return;

    measured = measureList(container, ticketId);
    holdSource(measured, ticketId);
  };

  // The list is measured again without the drag's look, which comes back for the last target so
  // the groups lie as they showed, and then for the target under the pointer: the gap stays under
  // the ticket and the drop names the new rows.
  const remeasure = (): void => {
    const container = groups.current;
    if (!measured || !container) return;

    const before = shownBefore(measured, ticketId, placement);
    const animate = stillList(container);
    measured = measureList(container, ticketId, measured.step);
    holdSource(measured, ticketId);

    placement = listPlacement(measured.shiftGroups, ticketId, shownTarget, measured.step);
    asked = NOT_ASKED;
    if (pointerY !== null) shownTarget = targetAt(pointerY);
    placement = listPlacement(measured.shiftGroups, ticketId, shownTarget, measured.step);
    showPlacement(measured, ticketId, placement);

    const after = placedInGroups(measured.groups, ticketId, placement, measured.step);
    const glide = glideRows(
      measured,
      placement,
      prefersReducedMotionNow() ? new Map<string, number>() : glideOffsets(before, after),
    );
    animate();
    glide();
  };

  return { env, measure, remeasure };
}
