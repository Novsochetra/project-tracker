import type { Status, TicketListItem } from '@tracker/shared';
import clsx from 'clsx';
import { useLayoutEffect, useRef, useState } from 'react';
import { useIsFlashing } from '../../app/flash';
import { SwipeActions } from '../../gestures';
import { useIsPhone } from '../../lib/media';
import { DROP_ROW_ATTRIBUTE } from './dnd/dropRow';
import { foldAway } from './dnd/listMotion';
import { LEAVING_ATTRIBUTE } from './dnd/listRows';
import { rowSwipeActions } from './rowSwipeActions';
import type { RowCallbacks } from './rowTypes';
import styles from './TicketRow.module.css';
import { TicketRowContent } from './TicketRowContent';

export interface TicketRowProps {
  ticket: TicketListItem;
  status: Status;
  next: Status | null;
  dragged: boolean;
  // Folding away under a collapsed group's Show more as a drop settles (dnd/useSettling.ts).
  leaving?: boolean;
  riseDelay: number | null;
  callbacks: RowCallbacks;
}

export function TicketRow(props: TicketRowProps) {
  const { ticket, status, next, dragged, leaving = false, riseDelay, callbacks } = props;
  const isPhone = useIsPhone();
  const flashing = useIsFlashing(ticket.key);
  // Fixed at mount, so a row rises once when "Show more" reveals it and never again.
  const [rise] = useState(riseDelay);
  const ref = useRef<HTMLDivElement>(null);
  // The fold holds the row closed until it is gone; shown again, it opens at once.
  useLayoutEffect(() => {
    const row = ref.current;
    if (!leaving || !row) return;

    const fold = foldAway(row);

    return () => fold?.cancel();
  }, [leaving]);
  const content = (
    <TicketRowContent ticket={ticket} status={status} dragged={dragged} callbacks={callbacks} />
  );

  return (
    <div
      ref={ref}
      className={clsx(styles.row, rise !== null && styles.rise)}
      style={rise === null ? undefined : { animationDelay: `${rise}ms` }}
      {...{ [DROP_ROW_ATTRIBUTE]: ticket.id, [LEAVING_ATTRIBUTE]: leaving || undefined }}
      inert={leaving}
    >
      {isPhone ? (
        <SwipeActions {...rowSwipeActions(ticket, next, callbacks)}>{content}</SwipeActions>
      ) : (
        content
      )}
      {flashing && <span className={styles.flash} aria-hidden="true" />}
    </div>
  );
}
