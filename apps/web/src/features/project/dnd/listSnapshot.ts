import type { Status, TicketListItem } from '@tracker/shared';
import { dropGroupId, dropGroupOf, dropGroupsIn } from './dropGroup';
import { dropRowId, dropRowsIn } from './dropRow';
import { DRAG_AWAY_ATTRIBUTE, GROUP_END_ATTRIBUTE } from './listRows';

export interface RowPlace {
  statusId: string;
  top: number;
}

// Where the list shows each thing, its slides and glides included: groups and rows on screen,
// each group's Show more within its group, and the group the dragged ticket's row folded away
// from.
export interface ListSnapshot {
  groups: Map<string, number>;
  rows: Map<string, RowPlace>;
  ends: Map<string, number>;
  away: string | null;
}

const emptySnapshot = (): ListSnapshot => ({
  groups: new Map(),
  rows: new Map(),
  ends: new Map(),
  away: null,
});

// What follows a group's rows shows below its padding (a drag grows the group there).
function endTop(section: Element, sectionTop: number): number | null {
  const end = section.querySelector(`[${GROUP_END_ATTRIBUTE}]`);
  if (!end) return null;

  const padding = Number.parseFloat(getComputedStyle(end).paddingTop) || 0;

  return end.getBoundingClientRect().top + padding - sectionTop;
}

export function snapshotList(container: HTMLElement | null): ListSnapshot {
  const snapshot = emptySnapshot();
  if (!container) return snapshot;

  for (const section of dropGroupsIn(container)) {
    const statusId = dropGroupId(section);
    const top = section.getBoundingClientRect().top;
    snapshot.groups.set(statusId, top);
    for (const row of dropRowsIn(section)) {
      snapshot.rows.set(dropRowId(row), { statusId, top: row.getBoundingClientRect().top });
    }

    const end = endTop(section, top);
    if (end !== null) snapshot.ends.set(statusId, end);
  }

  const away = container.querySelector(`[${DRAG_AWAY_ATTRIBUTE}]`);
  snapshot.away = away ? dropGroupOf(away) : null;

  return snapshot;
}

// What the list draws from. `active` while a ticket is dragged, held at its drop or settling;
// `zones` while the empty groups show their drop zones.
export interface ListWatch {
  tickets: readonly TicketListItem[];
  statuses: readonly Status[];
  zones: boolean;
  active: boolean;
}

// A live update, the move or the drop zones going away: the list's things move.
export const listChanged = (last: ListWatch, next: ListWatch): boolean =>
  (last.active || next.active) &&
  (last.tickets !== next.tickets || last.statuses !== next.statuses || (last.zones && !next.zones));
