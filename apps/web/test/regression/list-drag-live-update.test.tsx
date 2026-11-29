import { screen, waitFor, within } from '@testing-library/react';
import type { TicketListItem } from '@tracker/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listItem, makeBoard, STATUS, statuses } from '../../src/api/test/fixtures';
import { LIST_MOTION } from '../../src/features/project/dnd/listMotion';
import { resetListView } from '../../src/features/project/listViewStore';
import { editBoard, editTickets } from '../../src/features/project/test/editBoard';
import { animationsOf, mockAnimations } from '../../src/features/project/test/fakeAnimations';
import {
  endOf,
  mockListLayout,
  nextFrame,
  pointer,
  press,
  rowButton,
  rowOf,
  topOf,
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

const DONE = ['t-4', 't-5'];

let motion: ReturnType<typeof mockAnimations>;
let restore: Array<() => void> = [];

beforeEach(() => {
  motion = mockAnimations();
  restore = [skipAnimations(), mockPhone(false), mockListLayout(), motion.restore];
});

afterEach(() => {
  restore.forEach((undo) => undo());
  resetListView('MOB');
  document.documentElement.removeAttribute('data-ticket-drag');
});

const tops = (ids: readonly string[]) => ids.map((id) => topOf(rowOf(id)));

const entering = (id: string) =>
  animationsOf(rowOf(id)).some(
    (animation) => animation.id === LIST_MOTION.enter && animation.shown('opacity') === 0,
  );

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
  expect(tops(DONE)).toEqual([585, 673]);

  return { ...view, moveTicket };
}

// The list's drag measured its rows once, when it began (PT-289). A live update that changed the
// rows under the drag left a new row without its slide, over the gap, the drop named the
// neighbours of the old rows, and a change above the drag's group snapped everything below it.
describe('regression: the list drag follows a live update', () => {
  it('measures again when a ticket arrives in the group under the drag', async () => {
    const { queryClient, moveTicket } = await dragIntoDoneGap();

    editTickets(queryClient, (list) => [...list, listItem(6, STATUS.done, 500)]);
    await nextFrame();

    // MOB-6 came between MOB-4 and MOB-5: the gap stays under the ticket, MOB-6 fades in below
    // it, and MOB-5 starts where it showed, then glides down a slot.
    expect(tops(DONE)).toEqual([585, 673]);
    expect(topOf(rowOf('t-6'))).toBe(673);
    expect(entering('t-6')).toBe(true);
    expect(endOf(STATUS.done)?.style.paddingTop).toBe('44px');
    await motion.finishAll();
    expect(tops([...DONE, 't-6'])).toEqual([585, 717, 673]);

    pointer('pointerup', 645);
    await waitFor(() =>
      expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
        statusId: STATUS.done,
        beforeId: 't-6',
        afterId: 't-4',
      }),
    );
  });

  it('glides the groups below a ticket that arrives above them', async () => {
    const { queryClient } = await dragIntoDoneGap();
    const shown = tops(['t-3', ...DONE]);

    editTickets(queryClient, (list) => [...list, listItem(7, STATUS.todo, 5000)]);
    await nextFrame();

    expect(tops(['t-3', ...DONE])).toEqual(shown);
    expect(entering('t-7')).toBe(true);
    await motion.finishAll();
    // Everything below To do moved down a slot, and the gap stayed under the pointer (at 645),
    // now before MOB-4.
    expect(shown).toEqual([242, 585, 673]);
    expect(tops(['t-3', ...DONE])).toEqual([286, 673, 717]);
  });

  it('glides the groups below a status that appears above them', async () => {
    const { queryClient } = await dragIntoDoneGap();
    const shown = tops(['t-3', ...DONE]);

    const triage = { ...statuses[0]!, id: 's-triage', name: 'Triage', position: 0.5 };
    editBoard(queryClient, (board) => ({ ...board, statuses: [...board.statuses, triage] }));
    await nextFrame();

    expect(tops(['t-3', ...DONE])).toEqual(shown);
    const group = screen.getByRole('region', { name: 'Triage' });
    expect(animationsOf(group).map((animation) => animation.id)).toEqual([LIST_MOTION.enter]);
    await motion.finishAll();
    // A new empty group shows its drop zone while dragging (header 41, zone 64, gap 16), so
    // everything below it moved down 121px; the pointer (at 645) is no longer over Done, so its
    // gap closed.
    expect(tops(['t-3', ...DONE])).toEqual([363, 706, 750]);
  });

  it('keeps the pressed row, hidden where the drag began, when someone else moves it', async () => {
    const { queryClient, moveTicket } = await dragIntoDoneGap();
    const pressed = rowOf('t-1');

    editTickets(queryClient, (list) =>
      list.map((ticket) =>
        ticket.id === 't-1' ? { ...ticket, statusId: STATUS.progress, rank: -1000 } : ticket,
      ),
    );
    await nextFrame();

    // The same element, still in To do and hidden behind the ghost: a touch keeps reaching it.
    expect(rowOf('t-1')).toBe(pressed);
    const todo = screen.getByRole('region', { name: 'To do' });
    expect(pressed && todo.contains(pressed)).toBe(true);
    expect(pressed).toHaveAttribute('data-drag-source');
    expect(tops(DONE)).toEqual([585, 673]);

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

    editTickets(queryClient, (list) => list.filter((ticket) => ticket.id !== 't-1'));
    await nextFrame();

    expect(document.documentElement).not.toHaveAttribute('data-ticket-drag');
    expect(screen.queryByText('Ticket 1')).not.toBeInTheDocument();
    expect(screen.queryByText(/Drop here/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-drag-source]')).toBeNull();
    expect(endOf(STATUS.done)?.style.paddingTop).toBe('');
    const done = screen.getByRole('region', { name: 'Done' });
    expect(done.firstElementChild).not.toHaveAttribute('data-tint');
    await motion.finishAll();
    expect(topOf(rowOf('t-5'))).toBe(topOf(rowOf('t-4')) + 44);
    expect(within(done).getAllByRole('button', { name: /^MOB-\d/ })).toHaveLength(2);

    pointer('pointerup', 645);
    await nextFrame();
    expect(moveTicket).not.toHaveBeenCalled();
  });
});
