import { projectDisplayName, resolveFilter, type ProjectBoard } from '@tracker/shared';
import { useRef } from 'react';
import { useSheets } from '../../app/sheets/context';
import { useScreen } from '../../navigation';
import { groupBatch } from '../ready/doneBatch';
import { buildGroups, nextStatus, pinDragged } from './buildGroups';
import { DragGhost } from './dnd/DragGhost';
import { ListFrame } from './dnd/ListFrame';
import { useKeyboardMove } from './dnd/useKeyboardMove';
import { useListDrag } from './dnd/useListDrag';
import { NoMatches, NoTickets } from './ListEmptyStates';
import { isSearching, pickedLabel, pickedStatus, useListView } from './listViewStore';
import styles from './ProjectScreen.module.css';
import { RowActionSheets } from './RowActionSheets';
import { RowLabelSheet } from './RowLabelSheet';
import { TicketGroup } from './TicketGroup';
import { useRowCallbacks } from './useRowCallbacks';
import { useRowSheet } from './useRowSheet';
import { useRisePhase } from './useRisePhase';
import { useTicketMove } from './useTicketMove';

export function TicketList({ board }: { board: ProjectBoard }) {
  const { project, statuses, tickets } = board;
  const view = useListView(project.key);
  const { scrollRef } = useScreen();
  const sheets = useSheets();
  const containerRef = useRef<HTMLDivElement>(null);
  const moveTicket = useTicketMove(project.key);
  const { drag, shown, kept, pinned, frame, ghostRef, startDrag } = useListDrag({
    groups: containerRef,
    scroller: scrollRef,
    tickets,
    statuses,
    move: moveTicket,
  });
  const handleKeyDown = useKeyboardMove(project.key, view.filter, moveTicket);
  const rowSheet = useRowSheet();
  const callbacks = useRowCallbacks({
    projectKey: project.key,
    startDrag,
    handleKeyDown,
    showSheet: rowSheet.show,
  });
  const addTicket = (statusId?: string) =>
    sheets.open({ type: 'newTicket', projectKey: project.key, statusId });
  const label = pickedLabel(view, board.labels)?.id;
  const groups = buildGroups({
    ...view,
    label,
    statuses,
    tickets: pinDragged(tickets, pinned),
    dragging: shown !== null,
  });
  const rise = useRisePhase(resolveFilter(statuses, view.filter));

  const renderGroups = () => (
    <ListFrame
      frameRef={containerRef}
      className={styles.groups}
      watch={frame.watch}
      onChange={frame.onChange}
    >
      {groups.map((group, index) => (
        <TicketGroup
          key={group.status.id}
          projectKey={project.key}
          group={group}
          index={index}
          rise={rise}
          searching={isSearching(view)}
          next={nextStatus(statuses, group.status.id)}
          doneBatch={groupBatch(group.status, group.tickets, statuses)}
          drag={shown}
          kept={kept}
          callbacks={callbacks}
          onAdd={addTicket}
        />
      ))}
    </ListFrame>
  );
  const renderBody = () => {
    if (tickets.length === 0) {
      return <NoTickets projectName={projectDisplayName(project)} />;
    }

    if (groups.length > 0) return renderGroups();

    return (
      <NoMatches status={isSearching(view) ? undefined : pickedStatus(view, statuses)?.name} />
    );
  };

  return (
    <>
      {renderBody()}
      <DragGhost drag={drag} ghostRef={ghostRef} />
      <RowActionSheets sheet={rowSheet.sheet} statuses={statuses} onClose={rowSheet.close} />
      <RowLabelSheet sheet={rowSheet.sheet} board={board} onClose={rowSheet.close} />
    </>
  );
}
