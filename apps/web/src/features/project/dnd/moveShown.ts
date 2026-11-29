import { byRank, type DropTarget, type Placeable } from '@tracker/shared';

// Whether the list has the ticket where the drop put it, by the neighbour the move placed it
// against (planMove): a list that doesn't is from before the move, such as a live update.
export function showsMove(
  tickets: readonly Placeable[],
  ticketId: string,
  target: DropTarget,
): boolean {
  const group = tickets.filter((ticket) => ticket.statusId === target.statusId).sort(byRank);
  const index = group.findIndex((ticket) => ticket.id === ticketId);
  if (index < 0) return false;

  const before = group[index + 1]?.id ?? null;
  if (target.beforeId) return before === target.beforeId;

  return target.afterId ? group[index - 1]?.id === target.afterId : before === null;
}
