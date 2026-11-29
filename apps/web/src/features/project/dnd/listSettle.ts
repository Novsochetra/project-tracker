import { settleRows, shownTops } from '../../projects/reorder/reorderRows';
import { dropGroupOf } from './dropGroup';
import {
  applyStyles,
  DRAG_AWAY_ATTRIBUTE,
  groupEnds,
  listRows,
  releaseList,
  topInGroup,
} from './listRows';

// A row that comes into a group as a drop settles unfolds, and one that a collapsed group hides
// now folds away under its Show more (TicketRow.module.css).
export const ARRIVING_ATTRIBUTE = 'data-arriving';
export const LEAVING_ATTRIBUTE = 'data-leaving';

export interface ShownList {
  // Each row's top within its group, the dragged one left out.
  rows: Map<string, number>;
  // Where each group's Show more and Move all to Done showed within the group, below its growth.
  ends: Map<string, number>;
  // The group the dragged ticket's row had folded away from.
  folded: string | null;
}

interface Resize {
  element: HTMLElement;
  size: number;
}

const endTop = (end: HTMLElement): number =>
  topInGroup(end) + (Number.parseFloat(end.style.paddingTop) || 0);

export function readShownList(container: HTMLElement | null, draggedId: string): ShownList {
  const rows = shownTops(listRows(container), topInGroup);
  rows.delete(draggedId);
  const ends = new Map([...groupEnds(container)].map(([id, end]) => [id, endTop(end)]));
  const source = container?.querySelector(`[${DRAG_AWAY_ATTRIBUTE}]`);

  return { rows, ends, folded: source ? dropGroupOf(source) : null };
}

// Rows the drop didn't show: a collapsed group's next row once the ticket left it, and the
// ticket's own row back where it had folded away from. Each starts folded.
function foldArrivals(container: HTMLElement | null, shown: ShownList, draggedId: string) {
  const rows = [...listRows(container)].flatMap(([id, row]) => {
    const arrives = id === draggedId ? dropGroupOf(row) === shown.folded : !shown.rows.has(id);

    return arrives ? [row] : [];
  });
  const arrivals = rows.map((row) => ({ element: row, size: row.getBoundingClientRect().height }));
  for (const row of rows) {
    row.setAttribute(ARRIVING_ATTRIBUTE, '');
    row.style.height = '0px';
    row.style.opacity = '0';
  }

  return arrivals;
}

// What follows a group's rows that now sits higher than it showed (the group grew for a ticket
// that went behind its Show more, or the drag was cancelled) starts where it showed.
function liftedEnds(container: HTMLElement | null, shown: ShownList): Resize[] {
  return [...groupEnds(container)].flatMap(([id, end]) => {
    const was = shown.ends.get(id);
    const offset = was === undefined ? 0 : was - topInGroup(end);

    return offset >= 0.5 ? [{ element: end, size: offset }] : [];
  });
}

const leavingRows = (container: HTMLElement | null): Resize[] =>
  [...(container?.querySelectorAll<HTMLElement>(`[${LEAVING_ATTRIBUTE}]`) ?? [])].map((row) => ({
    element: row,
    size: row.getBoundingClientRect().height,
  }));

// The drag's look comes off for the move's own render. Each row glides from where it showed within
// its group, a row new to a group unfolds, a row a collapsed group now hides folds away, and what
// follows a group's rows glides up to them, so the cards change size without a jump.
export function settleList(
  container: HTMLElement | null,
  shown: ShownList,
  draggedId: string,
  glide: boolean,
): void {
  const animate = releaseList(container);
  const arrivals = glide ? foldArrivals(container, shown, draggedId) : [];
  settleRows(listRows(container), shown.rows, glide, topInGroup);
  const ends = glide ? liftedEnds(container, shown) : [];
  const leaving = leavingRows(container);
  for (const { element, size } of ends) element.style.paddingTop = `${size}px`;
  for (const { element, size } of leaving) element.style.height = `${size}px`;

  applyStyles(container);
  animate();
  for (const { element } of ends) element.style.paddingTop = '';
  for (const { element } of leaving) {
    element.style.height = '0px';
    element.style.opacity = '0';
  }

  for (const { element, size } of arrivals) {
    element.style.height = `${size}px`;
    element.style.opacity = '';
  }
}

// Once the rows have unfolded they take their own height again.
export function finishSettle(container: HTMLElement | null): void {
  for (const row of container?.querySelectorAll<HTMLElement>(`[${ARRIVING_ATTRIBUTE}]`) ?? []) {
    row.removeAttribute(ARRIVING_ATTRIBUTE);
    row.style.height = '';
    row.style.opacity = '';
  }
}
