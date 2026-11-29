import type { ListSnapshot } from './listSnapshot';

// How far each thing must start from where it now lies to show where it was, so it can glide
// into its place: groups on screen, rows within their group (which glides them along), and each
// group's Show more within its group. Rows and groups new to the list enter instead.
export interface ListFlip {
  groups: Map<string, number>;
  rows: Map<string, number>;
  ends: Map<string, number>;
  enteringRows: string[];
  enteringGroups: string[];
}

const moved = (offset: number): boolean => Math.abs(offset) >= 0.5;

function groupFlip(before: ListSnapshot, after: ListSnapshot, flip: ListFlip): void {
  for (const [statusId, top] of after.groups) {
    const was = before.groups.get(statusId);
    if (was === undefined) flip.enteringGroups.push(statusId);
    else if (moved(was - top)) flip.groups.set(statusId, was - top);
  }
}

function rowFlip(before: ListSnapshot, after: ListSnapshot, skip: string | null, flip: ListFlip) {
  for (const [id, place] of after.rows) {
    const was = before.rows.get(id);
    // A row in a group that enters comes in with it.
    const entering = (!was || was.statusId !== place.statusId) && before.groups.has(place.statusId);
    const offset = was ? was.top - place.top - (flip.groups.get(place.statusId) ?? 0) : 0;
    if (id === skip) continue;

    if (entering) flip.enteringRows.push(id);
    else if (was?.statusId === place.statusId && moved(offset)) flip.rows.set(id, offset);
  }
}

export function listFlip(before: ListSnapshot, after: ListSnapshot, skip: string | null): ListFlip {
  const flip: ListFlip = {
    groups: new Map(),
    rows: new Map(),
    ends: new Map(),
    enteringRows: [],
    enteringGroups: [],
  };
  groupFlip(before, after, flip);
  rowFlip(before, after, skip, flip);
  for (const [statusId, top] of after.ends) {
    const was = before.ends.get(statusId);
    if (was !== undefined && moved(was - top)) flip.ends.set(statusId, was - top);
  }

  return flip;
}
