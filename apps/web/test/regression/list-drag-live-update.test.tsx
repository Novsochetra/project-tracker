import { act, screen, waitFor } from '@testing-library/react';
import type { ProjectBoard, TicketListItem } from '@tracker/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '../../src/api';
import { listItem, makeBoard, STATUS } from '../../src/api/test/fixtures';
import { resetListView } from '../../src/features/project/listViewStore';
import {
  endOf,
  mockListLayout,
  nextFrame,
  pointer,
  press,
  rowButton,
  rowOf,
} from '../../src/features/project/test/listLayout';
import { renderProject } from '../../src/features/project/test/renderProject';
import { mockPhone, skipAnimations } from '../../src/overlays/testing';

vi.mock('../../src/features/projects/ProjectOptionsButton', () => ({
  ProjectOptionsButton: () => null,
}));

const tickets = (): TicketListItem[] => [
  listItem(1, STATUS.todo, 0),
  listItem(2, STATUS.todo, 1000),
  listItem(3, STATUS.progress, 0),
  listItem(4, STATUS.done, 0),
  listItem(5, STATUS.done, 1000),
];

let restore: Array<() => void> = [];

beforeEach(() => {
  restore = [skipAnimations(), mockPhone(false), mockListLayout()];
});

afterEach(() => {
  restore.forEach((undo) => undo());
  resetListView('MOB');
  document.documentElement.removeAttribute('data-ticket-drag');
});

async function dragIntoDoneGap() {
  const moveTicket = vi.fn(() => new Promise(() => undefined));
  const view = renderProject({ board: makeBoard(tickets()), client: { moveTicket } });
  await screen.findByRole('region', { name: 'Done' });

  // While dragging, Done is at 588 under two empty groups: MOB-4 629–673, MOB-5 673–717. Past
  // MOB-4's middle the ticket goes before MOB-5; its row folds away from To do, which moves Done
  // up 44px, and then the gap between MOB-4 and MOB-5 is at 629–673.
  press(rowButton('MOB-1'), 160);
  pointer('pointermove', 170);
  pointer('pointermove', 690);
  await nextFrame();
  pointer('pointermove', 645);
  await nextFrame();
  expect(rowOf('t-5')?.style.transform).toBe('translate3d(0, 44px, 0)');

  return { ...view, moveTicket };
}

function editBoard(
  queryClient: ReturnType<typeof renderProject>['queryClient'],
  change: (board: ProjectBoard) => ProjectBoard,
) {
  act(() => {
    queryClient.setQueryData<ProjectBoard>(queryKeys.board('MOB'), (board) =>
      board ? change(board) : board,
    );
  });
}

interface TransformWrite {
  value: string;
  still: boolean;
}

// What a row's offset is set to, and whether it was told to move at once then.
function recordTransform(row: HTMLElement): TransformWrite[] {
  const writes: TransformWrite[] = [];
  const style = row.style;
  Object.defineProperty(style, 'transform', {
    configurable: true,
    get: () => style.getPropertyValue('transform'),
    set: (value: string) => {
      writes.push({ value, still: row.hasAttribute('data-still') });
      style.setProperty('transform', value);
    },
  });

  return writes;
}

// The list's drag measured its rows once, when it began (PT-289). A live update that changed the
// rows under the drag left a new row without its slide, over the gap, and the drop named the
// neighbours of the old rows.
describe('regression: the list drag follows a live update', () => {
  it('measures again when a ticket arrives in the group under the drag', async () => {
    const { queryClient, moveTicket } = await dragIntoDoneGap();
    const writes = recordTransform(rowOf('t-5')!);

    editBoard(queryClient, (board) => ({
      ...board,
      tickets: [...board.tickets, listItem(6, STATUS.done, 500)],
    }));
    await nextFrame();

    // MOB-6 came between MOB-4 and MOB-5: the gap stays under the ticket, MOB-6 below it, and
    // MOB-5 glides down a slot from where it showed instead of jumping.
    expect(rowOf('t-6')?.style.transform).toBe('translate3d(0, 44px, 0)');
    expect(rowOf('t-5')?.style.transform).toBe('translate3d(0, 44px, 0)');
    expect(writes.slice(-2)).toEqual([
      { value: '', still: true },
      { value: 'translate3d(0, 44px, 0)', still: false },
    ]);
    expect(rowOf('t-4')?.style.transform).toBe('');
    expect(endOf(STATUS.done)?.style.paddingTop).toBe('44px');

    pointer('pointerup', 645);
    await waitFor(() =>
      expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
        statusId: STATUS.done,
        beforeId: 't-6',
        afterId: 't-4',
      }),
    );
  });

  it('keeps the dragged ticket hidden behind the ghost when someone else moves it', async () => {
    const { queryClient, moveTicket } = await dragIntoDoneGap();

    editBoard(queryClient, (board) => ({
      ...board,
      tickets: board.tickets.map((ticket) =>
        ticket.id === 't-1' ? { ...ticket, statusId: STATUS.progress, rank: -1000 } : ticket,
      ),
    }));
    await nextFrame();

    const progress = screen.getByRole('region', { name: 'In progress' });
    const source = rowOf('t-1');
    expect(source && progress.contains(source)).toBe(true);
    expect(source).toHaveAttribute('data-drag-source');
    expect(source).toHaveAttribute('data-drag-away');
    expect(source?.style.height).toBe('0px');
    expect(rowOf('t-5')?.style.transform).toBe('translate3d(0, 44px, 0)');

    pointer('pointerup', 645);
    await waitFor(() =>
      expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
        statusId: STATUS.done,
        beforeId: 't-5',
        afterId: 't-4',
      }),
    );
  });

  it('ends the drag when the ticket is deleted or moved to another project', async () => {
    const { queryClient, moveTicket } = await dragIntoDoneGap();

    editBoard(queryClient, (board) => ({
      ...board,
      tickets: board.tickets.filter((ticket) => ticket.id !== 't-1'),
    }));
    await nextFrame();

    expect(document.documentElement).not.toHaveAttribute('data-ticket-drag');
    expect(screen.queryByText('Ticket 1')).not.toBeInTheDocument();
    expect(screen.queryByText(/Drop here/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-drag-source]')).toBeNull();
    expect(endOf(STATUS.done)?.style.paddingTop).toBe('');
    expect(rowOf('t-5')?.style.transform).toBe('');
    const done = screen.getByRole('region', { name: 'Done' });
    expect(done.firstElementChild).not.toHaveAttribute('data-tint');

    pointer('pointerup', 645);
    await nextFrame();
    expect(moveTicket).not.toHaveBeenCalled();
  });
});
