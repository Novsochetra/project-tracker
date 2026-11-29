import { act } from '@testing-library/react';
import type { ProjectBoard, TicketListItem } from '@tracker/shared';
import { queryKeys } from '../../../api';
import type { renderProject } from './renderProject';

type QueryClient = ReturnType<typeof renderProject>['queryClient'];

// A live update of the board, as a refetch brings one.
export function editBoard(queryClient: QueryClient, change: (board: ProjectBoard) => ProjectBoard) {
  act(() => {
    queryClient.setQueryData<ProjectBoard>(queryKeys.board('MOB'), (board) =>
      board ? change(board) : board,
    );
  });
}

export const editTickets = (
  queryClient: QueryClient,
  change: (tickets: TicketListItem[]) => TicketListItem[],
) => editBoard(queryClient, (board) => ({ ...board, tickets: change(board.tickets) }));
