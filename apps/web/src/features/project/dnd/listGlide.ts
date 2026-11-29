import { dropGroupId, dropGroupsIn } from './dropGroup';
import { listFlip } from './listFlip';
import { enter, glideFrom, isUnfolding, LIST_MOTION, padFrom, readAtRest } from './listMotion';
import { groupEnds, LEAVING_ATTRIBUTE, listRows } from './listRows';
import { snapshotList, type ListSnapshot } from './listSnapshot';

const restingPadding = (end: HTMLElement): number => Number.parseFloat(end.style.paddingTop) || 0;

const RESTING = [LIST_MOTION.glide, LIST_MOTION.enter, LIST_MOTION.pad];

function padEnds(container: HTMLElement, offsets: Map<string, number>): void {
  const ends = groupEnds(container);
  for (const [statusId, offset] of offsets) {
    const end = ends.get(statusId);
    // Padding can't go below none: what moved down glides there instead, the card already grown.
    if (end && restingPadding(end) + offset >= 0) padFrom(end, offset);
    else glideFrom(end, offset);
  }
}

function enterRows(rows: Map<string, HTMLElement>, ids: readonly string[]): void {
  for (const id of ids) {
    const row = rows.get(id);
    if (row && !isUnfolding(row) && !row.hasAttribute(LEAVING_ATTRIBUTE)) enter(row);
  }
}

// After the list changed, with its new look written: every group, row and Show more starts where
// it showed before (`before`, read just ahead of the change) and glides into its place, and a row
// or group new to the list fades in. The skipped row is the dragged ticket's: the ghost is it.
export function glideList(
  container: HTMLElement | null,
  before: ListSnapshot,
  skip: string | null = null,
): void {
  if (!container) return;

  // Show more first: when it moved up, its padding holds the card, and what lies below it, where
  // it showed and then lets them up with it, so nothing below needs a glide of its own for that.
  const atRest = readAtRest(container, () => snapshotList(container), RESTING);
  padEnds(container, listFlip(before, atRest, skip).ends);
  const flip = listFlip(
    before,
    readAtRest(container, () => snapshotList(container)),
    skip,
  );

  const sections = new Map(
    dropGroupsIn(container).map((section) => [dropGroupId(section), section]),
  );
  for (const [statusId, offset] of flip.groups) glideFrom(sections.get(statusId), offset);
  for (const statusId of flip.enteringGroups) {
    const section = sections.get(statusId);
    if (section) enter(section);
  }

  const rows = listRows(container);
  for (const [id, offset] of flip.rows) glideFrom(rows.get(id), offset);
  enterRows(rows, flip.enteringRows);
}
