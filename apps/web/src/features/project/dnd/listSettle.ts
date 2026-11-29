import { applyStyles, moveRow, STILL_ATTRIBUTE } from '../../projects/reorder/reorderRows';
import { dropGroupOf } from './dropGroup';
import { glideList } from './listGlide';
import { unfold } from './listMotion';
import { listRows, releaseList } from './listRows';
import type { ListSnapshot } from './listSnapshot';

// Rows the list didn't show before unfold into their places: a collapsed group's next row once the
// ticket left it, and the ticket's own row back in the group it had folded away from. All heights
// are read before any row starts at none.
function unfoldArrivals(container: HTMLElement, before: ListSnapshot, draggedId: string): void {
  const arrivals = [...listRows(container)].flatMap(([id, row]) => {
    const arrives = id === draggedId ? dropGroupOf(row) === before.away : !before.rows.has(id);

    return arrives ? [{ row, height: row.getBoundingClientRect().height }] : [];
  });
  for (const { row, height } of arrivals) unfold(row, height);
}

// The drag's look comes off at once for the move's own render. With `glide`, each row and group
// then starts where it showed (`before`) and glides into its place, a row new to its group
// unfolds, and Show more glides up to the rows; a row a collapsed group now hides folds away by
// itself (TicketRow).
export function settleList(
  container: HTMLElement | null,
  before: ListSnapshot,
  draggedId: string,
  glide: boolean,
): void {
  if (!container) return;

  const animate = releaseList(container);
  const rows = [...listRows(container).values()];
  for (const row of rows) {
    row.setAttribute(STILL_ATTRIBUTE, '');
    moveRow(row, 0);
  }

  applyStyles(container);
  for (const row of rows) row.removeAttribute(STILL_ATTRIBUTE);
  if (glide) {
    unfoldArrivals(container, before, draggedId);
    glideList(container, before, draggedId);
  }

  animate();
}
