import type { DropTarget, Status, TicketListItem } from '@tracker/shared';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotionNow } from '../../../lib/media';
import type { MoveTicket } from '../useTicketMove';
import { listDrag, type ListDragSession, type ListElements } from './listEnvironment';
import { glideList } from './listGlide';
import { listRows } from './listRows';
import { settleList } from './listSettle';
import { snapshotList, type ListSnapshot, type ListWatch } from './listSnapshot';
import { showsMove } from './moveShown';
import { useSettling, type KeptRows } from './useSettling';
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
  // The ticket the list draws where the drag began, until the move shows (pinDragged).
  pinned: TicketListItem | null;
  // For the list's ListFrame: what it draws from, and where to hand a change.
  frame: { watch: ListWatch; onChange: (before: ListSnapshot) => void };
}

interface Pending {
  ticketId: string;
  target: DropTarget | null;
  session: ListDragSession | null;
}

function useHeldDrag(drag: DragState | null, holding: boolean): DragState | null {
  const [last, setLast] = useState(drag);
  if (drag && drag !== last) setLast(drag);

  return drag ?? (holding ? last : null);
}

function pinnedTicket(
  drag: DragState | null,
  shown: DragState | null,
  held: DropTarget | null,
  tickets: readonly TicketListItem[],
): TicketListItem | null {
  if (drag) return drag.ticket;

  return shown && held && !showsMove(tickets, shown.ticket.id, held) ? shown.ticket : null;
}

interface ChangeContext {
  drag: TicketDrag;
  session: ListDragSession | null;
  waiting: Pending | null;
  tickets: readonly TicketListItem[];
  finish: (waiting: Pending | null) => void;
  container: HTMLElement | null;
}

// After the list changed: a ticket that left the board (deleted, or moved to another project)
// ends its drag as a cancel would; the list is measured again under a drag or a held drop; the
// move settles it; anything else glides from where it showed.
function followChange(before: ListSnapshot, context: ChangeContext): void {
  const { drag, session, waiting, tickets, finish, container } = context;
  const draggedId = drag.drag?.ticket.id;
  if (draggedId) {
    if (tickets.some((ticket) => ticket.id === draggedId)) {
      session?.remeasure(before, true);
      drag.refresh();
    } else {
      drag.cancel();
    }

    return;
  }

  if (waiting?.target && showsMove(tickets, waiting.ticketId, waiting.target)) finish(waiting);
  else if (waiting) waiting.session?.remeasure(before, false);
  else if (!prefersReducedMotionNow()) glideList(container, before);
}

// The list's ticket drag: the rows slide aside to open the gap where the ticket lands, and keep
// their places from the drop until the move shows, so nothing jumps on the way. Whatever changes
// the list meanwhile (a live update, the move, the drop zones going) glides from where it showed.
export function useListDrag(input: ListDragInput): ListDrag {
  const { groups, scroller, tickets, statuses, move } = input;
  const session = useRef<ListDragSession | null>(null);
  const pending = useRef<Pending | null>(null);
  // Where the list showed things just ahead of the change being handled, for a settle it brings.
  const lastShown = useRef<ListSnapshot | null>(null);
  const [held, setHeld] = useState<DropTarget | null>(null);
  // While the drop's move is on its way: a refusal's rollback glides back too.
  const [moving, setMoving] = useState(false);
  const settling = useSettling(groups);
  const { keep, settled, clear } = settling;

  const finish = useCallback(
    (waiting: Pending | null) => {
      if (!waiting || waiting !== pending.current) return;

      pending.current = null;
      const before = lastShown.current ?? snapshotList(groups.current);
      settleList(groups.current, before, waiting.ticketId, !prefersReducedMotionNow());
      setHeld(null);
      settled();
    },
    [groups, settled],
  );

  const environment = useCallback(
    (ticket: TicketListItem) => {
      clear();
      const onEnd = (target: DropTarget | null) => {
        pending.current = { ticketId: ticket.id, target, session: session.current };
        session.current = null;
        if (!target) {
          finish(pending.current);

          return;
        }

        setHeld(target);
        keep([...listRows(groups.current).keys()].filter((id) => id !== ticket.id));
      };

      session.current = listDrag({ groups, scroller }, ticket.id, onEnd);

      return session.current.env;
    },
    [clear, finish, groups, keep, scroller],
  );

  const onDrop = (ticket: TicketListItem, target: DropTarget) => {
    const waiting = pending.current;
    const request = move(ticket.id, target);
    // The move's own render settles the rows; this covers one that doesn't move or never shows.
    if (!request) {
      finish(waiting);

      return;
    }

    setMoving(true);
    void request.finally(() => {
      finish(waiting);
      setMoving(false);
    });
  };

  const drag = useTicketDrag({ environment, onDrop });
  const dragging = drag.drag !== null;
  // After the drag's first render, which shows the empty groups' drop zones.
  useLayoutEffect(() => {
    if (dragging) session.current?.measure();
  }, [dragging]);

  const onChange = (before: ListSnapshot) => {
    lastShown.current = before;
    followChange(before, {
      drag,
      session: session.current,
      waiting: pending.current,
      tickets,
      finish,
      container: groups.current,
    });
    lastShown.current = null;
  };

  const shown = useHeldDrag(drag.drag, held !== null);
  const watch: ListWatch = {
    tickets,
    statuses,
    zones: shown !== null,
    active: shown !== null || moving || settling.active,
  };

  return {
    ...drag,
    shown,
    kept: settling.kept,
    pinned: pinnedTicket(drag.drag, shown, held, tickets),
    frame: { watch, onChange },
  };
}
