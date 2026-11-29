import { notifyManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listItem, makeBoard, STATUS } from '../../src/api/test/fixtures';
import { resetListView } from '../../src/features/project/listViewStore';
import { editTickets } from '../../src/features/project/test/editBoard';
import { mockAnimations } from '../../src/features/project/test/fakeAnimations';
import {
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

let motion: ReturnType<typeof mockAnimations>;
let restore: Array<() => void> = [];

beforeEach(() => {
  motion = mockAnimations();
  // A board update renders at once, so one can land between a drop and the move's own update,
  // as a refetch does in the browser.
  notifyManager.setScheduler((callback) => callback());
  restore = [skipAnimations(), mockPhone(false), mockListLayout(), motion.restore];
});

afterEach(() => {
  restore.forEach((undo) => undo());
  notifyManager.setScheduler((callback) => setTimeout(callback, 0));
  resetListView('MOB');
  document.documentElement.removeAttribute('data-ticket-drag');
});

const keysIn = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('button', { name: /^MOB-\d+\b/ })
    .map((row) => /^MOB-\d+/.exec(row.getAttribute('aria-label') ?? row.textContent ?? '')?.[0]);

const tickets = () => [
  listItem(1, STATUS.todo, 0),
  listItem(2, STATUS.todo, 1000),
  listItem(3, STATUS.progress, 0),
  listItem(4, STATUS.done, 0),
  listItem(5, STATUS.done, 1000),
];

function renderList() {
  const moveTicket = vi.fn(() => new Promise(() => undefined));

  return { ...renderProject({ board: makeBoard(tickets()), client: { moveTicket } }), moveTicket };
}

// From the drop until the move shows the rows keep their drag look (PT-289), but any new list let
// them go: a live update landing before the move's own render settled them a moment early, and
// the move then jumped them. A row such an update brought in also showed without its slide.
describe('regression: a dropped list drag holds until the move shows', () => {
  it('keeps the rows in place through an update that does not show the move', async () => {
    const { queryClient } = renderList();
    await screen.findByRole('region', { name: 'To do' });

    // MOB-1 at 141–185, MOB-2 at 185–229: above MOB-1's middle MOB-2 goes first.
    press(rowButton('MOB-2'), 200);
    pointer('pointermove', 210);
    pointer('pointermove', 150);
    await nextFrame();
    const shown = topOf(rowOf('t-1'));
    pointer('pointerup', 150);
    // A live update of another ticket lands before the move's own.
    editTickets(queryClient, (list) =>
      list.map((ticket) => (ticket.id === 't-4' ? { ...ticket, title: 'Renamed' } : ticket)),
    );
    expect(topOf(rowOf('t-1'))).toBe(shown);

    await waitFor(() => expect(keysIn('To do')[0]).toBe('MOB-2'));
    // The move shows: MOB-1 is already where it belongs, so nothing moves.
    expect(topOf(rowOf('t-1'))).toBe(shown);
    await motion.finishAll();
    expect(topOf(rowOf('t-1'))).toBe(shown);
  });

  it('gives a row an update brings in its slide beside the held gap', async () => {
    const { queryClient, moveTicket } = renderList();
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
    pointer('pointerup', 645);

    // An agent adds MOB-6 after MOB-5 before the move shows: it sits below MOB-5, not over it.
    editTickets(queryClient, (list) => [...list, listItem(6, STATUS.done, 2000)]);
    expect(topOf(rowOf('t-6'))).toBe(topOf(rowOf('t-5')) + 44);
    expect(topOf(rowOf('t-5'))).toBe(topOf(rowOf('t-4')) + 88);

    await waitFor(() => expect(keysIn('Done')).toEqual(['MOB-4', 'MOB-1', 'MOB-5', 'MOB-6']));
    expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
      statusId: STATUS.done,
      beforeId: 't-5',
      afterId: 't-4',
    });
    await motion.finishAll();
    const done = ['t-4', 't-1', 't-5', 't-6'].map((id) => topOf(rowOf(id)));
    expect(done.slice(1).map((top, index) => top - (done[index] ?? 0))).toEqual([44, 44, 44]);
  });
});
