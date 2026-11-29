import type { DropTarget, Status, TicketListItem } from '@tracker/shared';
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { prefersReducedMotionNow } from '../../../lib/media';
import type { MoveTicket } from '../useTicketMove';
import { listDrag, type ListDragSession, type ListElements } from './listEnvironment';
import { readShownList, settleList, type ShownList } from './listSettle';
import { showsMove } from './moveShown';
import { useKeptRows, type KeptRows } from './useKeptRows';
import { useTicketDrag, type DragState, type TicketDrag } from './useTicketDrag';

export interface ListDragInput extends ListElements {
  // The board's tickets: the one that shows the drop in its place is the drop's move, shown.
  tickets: readonly TicketListItem[];
  statuses: readonly Status[];
  move: MoveTicket;
}

export interface ListDrag extends TicketDrag {
  // The drag as the list draws it: from the drop until the move shows, the last frame's.
  shown: DragState | null;
  // The rows shown at the drop, drawn until the settle has folded away those the move hides.
  kept: KeptRows;
}

interface Pending {
  ticketId: string;
  target: DropTarget | null;
  shown: ShownList;
}

function useHeldDrag(drag: DragState | null, holding: boolean): DragState | null {
  const [last, setLast] = useState(drag);
  if (drag && drag !== last) setLast(drag);

  return drag ?? (holding ? last : null);
}

// The ticket as the list has it now: a live update may have moved it.
function withTicket(drag: DragState | null, tickets: readonly TicketListItem[]) {
  const ticket = drag && tickets.find((candidate) => candidate.id === drag.ticket.id);

  return drag && ticket && ticket !== drag.ticket ? { ...drag, ticket } : drag;
}

// Runs after a render that brought a new list, before it paints.
function useListChange(list: readonly unknown[], onChange: () => void): void {
  const last = useRef(list);
  useLayoutEffect(() => {
    const changed = list.some((item, index) => item !== last.current[index]);
    last.current = list;
    if (changed) onChange();
  });
}

// A live update under the drag: the list is measured again, and a ticket that left the board
// (deleted, or moved to another project) ends the drag as a cancel would.
function useLiveUpdate(
  input: ListDragInput,
  drag: TicketDrag,
  session: RefObject<ListDragSession | null>,
) {
  const draggedId = drag.drag?.ticket.id;
  useListChange([input.tickets, input.statuses], () => {
    if (!draggedId) return;

    if (input.tickets.some((ticket) => ticket.id === draggedId)) {
      session.current?.remeasure();
      drag.refresh();
    } else {
      drag.cancel();
    }
  });
}

// The list's ticket drag: the rows slide aside to open the gap where the ticket lands, and keep
// their places from the drop until the move shows, so nothing jumps on the way.
export function useListDrag(input: ListDragInput): ListDrag {
  const { groups, scroller, tickets, move } = input;
  const session = useRef<ListDragSession | null>(null);
  const pending = useRef<Pending | null>(null);
  const [holding, setHolding] = useState(false);
  const { rows: kept, keep, settled, clear } = useKeptRows(groups);

  const finish = useCallback(
    (waiting: Pending | null) => {
      if (!waiting || waiting !== pending.current) return;

      pending.current = null;
      settleList(groups.current, waiting.shown, waiting.ticketId, !prefersReducedMotionNow());
      setHolding(false);
      settled();
    },
    [groups, settled],
  );
  // Before the moved ticket is drawn in its new place. A list from before the move, such as a
  // live update landing first, keeps the rows where they are.
  useLayoutEffect(() => {
    const waiting = pending.current;
    if (waiting?.target && showsMove(tickets, waiting.ticketId, waiting.target)) finish(waiting);
  }, [tickets, finish]);

  const environment = useCallback(
    (ticket: TicketListItem) => {
      clear();
      const onEnd = (target: DropTarget | null) => {
        session.current = null;
        const shown = readShownList(groups.current, ticket.id);
        pending.current = { ticketId: ticket.id, target, shown };
        if (!target) {
          finish(pending.current);

          return;
        }

        setHolding(true);
        keep(shown.rows);
      };

      session.current = listDrag({ groups, scroller }, ticket.id, onEnd);

      return session.current.env;
    },
    [clear, finish, groups, keep, scroller],
  );

  const onDrop = (ticket: TicketListItem, target: DropTarget) => {
    const waiting = pending.current;
    const moving = move(ticket.id, target);
    // The move's own render settles the rows; this covers one that doesn't move or never shows.
    if (moving) void moving.finally(() => finish(waiting));
    else finish(waiting);
  };

  const drag = useTicketDrag({ environment, onDrop });
  const dragging = drag.drag !== null;
  // After the drag's first render, which shows the empty groups' drop zones.
  useLayoutEffect(() => {
    if (dragging) session.current?.measure();
  }, [dragging]);
  useLiveUpdate(input, drag, session);

  const shown = withTicket(useHeldDrag(drag.drag, holding), tickets);

  return { ...drag, shown, kept };
}
