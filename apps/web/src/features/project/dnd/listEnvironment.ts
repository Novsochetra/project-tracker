import type { DropTarget } from '@tracker/shared';
import type { RefObject } from 'react';
import { isPhoneNow, prefersReducedMotionNow } from '../../../lib/media';
import { autoScrollStep, scrollAlong } from './autoScroll';
import { dropTargetAt, sameTarget } from './dropTarget';
import { glideList } from './listGlide';
import { readAtRest } from './listMotion';
import { holdSource, measureList, showPlacement, stillList } from './listRows';
import type { MeasuredList } from './listRows';
import { groupsAt, listPlacement, NO_PLACEMENT, placedGroups, type Placement } from './listShift';
import type { ListSnapshot } from './listSnapshot';
import type { TicketDragEnvironment } from './useTicketDrag';

export interface ListElements {
  groups: RefObject<HTMLElement | null>;
  scroller: RefObject<HTMLElement | null>;
}

export interface ListDragSession {
  env: TicketDragEnvironment;
  // After the drag's first render, which shows the empty groups' drop zones.
  measure: () => void;
  // After a render that changed the list under the drag or the held drop, such as a live update.
  // `before` is where the list showed things just ahead of it; `retarget` reads the target under
  // the pointer again (while dragging), else the drop's target stays.
  remeasure: (before: ListSnapshot, retarget: boolean) => void;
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

    measured = readAtRest(container, () => measureList(container, ticketId));
    holdSource(measured, ticketId);
  };

  // The list is measured again without the drag's look (and at the end of its glides), which comes
  // back for the last target so the groups lie as they showed, and then for the target under the
  // pointer: the gap stays under the ticket, as iOS keeps a lifted row's place under the finger,
  // and the drop names the new rows. Then everything glides from where it showed.
  const remeasure = (before: ListSnapshot, retarget: boolean): void => {
    const container = groups.current;
    if (!measured || !container) return;

    const step = measured.step;
    const animate = stillList(container);
    measured = readAtRest(container, () => measureList(container, ticketId, step));
    holdSource(measured, ticketId);

    placement = listPlacement(measured.shiftGroups, ticketId, shownTarget, measured.step);
    if (retarget && pointerY !== null) {
      asked = NOT_ASKED;
      shownTarget = targetAt(pointerY);
      placement = listPlacement(measured.shiftGroups, ticketId, shownTarget, measured.step);
    }

    showPlacement(measured, ticketId, placement);
    if (!prefersReducedMotionNow()) glideList(container, before, ticketId);
    animate();
  };

  return { env, measure, remeasure };
}
