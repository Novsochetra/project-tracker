import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { TicketListItem } from '@tracker/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deferred } from '../../src/api/test/deferred';
import { listItem, makeBoard, STATUS } from '../../src/api/test/fixtures';
import { resetListView } from '../../src/features/project/listViewStore';
import { editTickets } from '../../src/features/project/test/editBoard';
import { animationsOf, mockAnimations } from '../../src/features/project/test/fakeAnimations';
import {
  heightOfRow,
  mockListLayout,
  nextFrame,
  pointer,
  press,
  rowButton,
  rowOf,
  showMore,
  topOf,
} from '../../src/features/project/test/listLayout';
import { renderProject } from '../../src/features/project/test/renderProject';
import { mockPhone, skipAnimations } from '../../src/overlays/testing';

vi.mock('../../src/features/projects/ProjectOptionsButton', () => ({
  ProjectOptionsButton: () => null,
}));

const many = (from: number, statusId: string, count: number): TicketListItem[] =>
  Array.from({ length: count }, (_, index) => listItem(from + index, statusId, index * 1000));

const doneRowIds = () =>
  [...screen.getByRole('region', { name: 'Done' }).querySelectorAll('[data-drop-row]')].map(
    (row) => row.getAttribute('data-drop-row') ?? '',
  );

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

function renderCollapsedDone(moving: Promise<never> = new Promise(() => undefined)) {
  const tickets = [listItem(1, STATUS.todo, 0), listItem(2, STATUS.todo, 1000)];
  const moveTicket = vi.fn(() => moving);
  const view = renderProject({
    board: makeBoard([...tickets, ...many(11, STATUS.done, 7)]),
    client: { moveTicket },
  });

  return { ...view, moveTicket };
}

// Dragging shows Done at 608 under three empty groups, its rows MOB-11 to MOB-15 from 649 down,
// 44px each, then Show more. MOB-1 folding away from To do moves Done up 44px.
async function dragIntoDone(y: number) {
  await screen.findByRole('button', { name: /Show 2 more/ });
  press(rowButton('MOB-1'), 160);
  pointer('pointermove', 170);
  pointer('pointermove', y - 1);
  await nextFrame();
  pointer('pointermove', y);
  await nextFrame();
}

const doneTops = () => ({
  rows: doneRowIds().map((id) => topOf(rowOf(id))),
  showMore: topOf(showMore(STATUS.done)),
});

// Dropping into a collapsed group pushed its last shown row behind Show more as the move showed:
// the row vanished, Show more snapped up a slot, and a row shown again (a failed move, a live
// update, Show more tapped) kept the fold's inline height of none.
describe('regression: a drop into a collapsed group settles smoothly', () => {
  it('folds away the row the drop pushes behind Show more', async () => {
    const { moveTicket } = renderCollapsedDone();
    // Between MOB-12 and MOB-13.
    await dragIntoDone(701);
    const before = doneTops();
    pointer('pointerup', 701);
    await screen.findByRole('button', { name: /Show 3 more/ });
    expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
      statusId: STATUS.done,
      beforeId: 't-13',
      afterId: 't-12',
    });

    // MOB-15 is still drawn at full height and folds from there: Show more hasn't moved.
    expect(heightOfRow('t-15')).toBe(44);
    expect(rowOf('t-15')).toHaveAttribute('inert');
    expect(topOf(showMore(STATUS.done))).toBe(before.showMore);

    await motion.finishAll();
    await waitFor(() => expect(rowOf('t-15')).toBeNull());
    expect(doneRowIds().map(heightOfRow)).toEqual([44, 44, 44, 44, 44]);
  });

  it('glides Show more up when the ticket goes behind it', async () => {
    renderCollapsedDone();
    // After MOB-15, the last row shown.
    await dragIntoDone(841);
    const before = doneTops();
    pointer('pointerup', 841);
    await screen.findByRole('button', { name: /Show 3 more/ });

    // Everything starts where it showed, and only then glides.
    expect(doneTops()).toEqual(before);
    await motion.finishAll();
    expect(topOf(showMore(STATUS.done))).toBeLessThan(before.showMore);
  });

  it('unfolds the row a collapsed group shows again once the ticket left it', async () => {
    const tickets = [...many(1, STATUS.todo, 8), listItem(11, STATUS.done, 0)];
    renderProject({
      board: makeBoard(tickets),
      client: { moveTicket: vi.fn(() => new Promise(() => undefined)) },
    });
    await screen.findByRole('button', { name: /Show 3 more/ });

    // To do shows MOB-1 to MOB-5 and Show more; Done's MOB-11 sits at 821–865 while dragging.
    press(rowButton('MOB-1'), 160);
    pointer('pointermove', 170);
    pointer('pointermove', 850);
    await nextFrame();
    pointer('pointerup', 850);
    await screen.findByRole('button', { name: /Show 2 more/ });

    expect(heightOfRow('t-6')).toBe(0);
    await motion.finishAll();
    expect(heightOfRow('t-6')).toBe(44);
    expect(rowOf('t-6')?.getAttribute('style') ?? '').toBe('');
  });

  it('shows the folding row again, full height, when the move fails', async () => {
    const moving = deferred<never>();
    renderCollapsedDone(moving.promise);
    await dragIntoDone(701);
    pointer('pointerup', 701);
    await screen.findByRole('button', { name: /Show 3 more/ });
    expect(rowOf('t-15')).toHaveAttribute('data-leaving');

    moving.reject(new Error('Refused'));
    await screen.findByRole('button', { name: /Show 2 more/ });
    await motion.finishAll();

    expect(doneRowIds()).toEqual(['t-11', 't-12', 't-13', 't-14', 't-15']);
    expect(doneRowIds().map(heightOfRow)).toEqual([44, 44, 44, 44, 44]);
    expect(rowOf('t-15')).not.toHaveAttribute('inert');
    expect(animationsOf(rowOf('t-15'))).toEqual([]);
    expect(rowOf('t-15')?.getAttribute('style') ?? '').toBe('');
  });

  it('shows the folding row again when a live update makes room for it', async () => {
    const { queryClient } = renderCollapsedDone();
    await dragIntoDone(701);
    pointer('pointerup', 701);
    await screen.findByRole('button', { name: /Show 3 more/ });
    expect(rowOf('t-15')).toHaveAttribute('data-leaving');

    // An agent moves MOB-11 out of Done while MOB-15 folds.
    editTickets(queryClient, (tickets) =>
      tickets.map((ticket) =>
        ticket.id === 't-11' ? { ...ticket, statusId: STATUS.todo } : ticket,
      ),
    );
    await nextFrame();
    await motion.finishAll();

    expect(doneRowIds()).toContain('t-15');
    expect(rowOf('t-15')).not.toHaveAttribute('data-leaving');
    expect(heightOfRow('t-15')).toBe(44);
    expect(rowOf('t-15')?.getAttribute('style') ?? '').toBe('');
  });

  it('shows the folding row again when Show more is tapped meanwhile', async () => {
    renderCollapsedDone();
    await dragIntoDone(701);
    pointer('pointerup', 701);
    await userEvent.click(await screen.findByRole('button', { name: /Show 3 more/ }));
    await motion.finishAll();

    expect(doneRowIds()).toHaveLength(8);
    expect(heightOfRow('t-15')).toBe(44);
    expect(rowOf('t-15')?.getAttribute('style') ?? '').toBe('');
  });
});
