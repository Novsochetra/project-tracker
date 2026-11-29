import { act, screen, waitFor, within } from '@testing-library/react';
import type { ProjectBoard } from '@tracker/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryKeys } from '../../src/api';
import { deferred } from '../../src/api/test/deferred';
import { STATUS } from '../../src/api/test/fixtures';
import { resetListView } from '../../src/features/project/listViewStore';
import {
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

let restore: Array<() => void> = [];

beforeEach(() => {
  restore = [skipAnimations(), mockPhone(false), mockListLayout()];
});

afterEach(() => {
  restore.forEach((undo) => undo());
  resetListView('MOB');
  document.documentElement.removeAttribute('data-ticket-drag');
});

// From the drop until the move shows the rows keep their drag look (PT-289), but any new list let
// them go: a live update landing before the move's own render settled them a moment early, and
// the move then jumped them.
describe('regression: a dropped list drag settles only once the move shows', () => {
  it('keeps the rows in place through an update that does not show the move', async () => {
    const moveTicket = vi.fn(() => new Promise(() => undefined));
    const { queryClient } = renderProject({ client: { moveTicket } });
    await screen.findByRole('region', { name: 'To do' });
    // The move's optimistic change waits for in-flight reads to be cancelled first.
    const cancelled = deferred<void>();
    vi.spyOn(queryClient, 'cancelQueries').mockReturnValue(cancelled.promise);

    // MOB-1 at 141–185, MOB-2 at 185–229: above MOB-1's middle MOB-2 goes first.
    press(rowButton('MOB-2'), 200);
    pointer('pointermove', 210);
    pointer('pointermove', 150);
    await nextFrame();
    pointer('pointerup', 150);
    expect(rowOf('t-1')?.style.transform).toBe('translate3d(0, 44px, 0)');

    // A live update of another ticket lands first.
    act(() => {
      queryClient.setQueryData<ProjectBoard>(queryKeys.board('MOB'), (board) =>
        board
          ? {
              ...board,
              tickets: board.tickets.map((ticket) =>
                ticket.id === 't-4' ? { ...ticket, title: 'Renamed by an agent' } : ticket,
              ),
            }
          : board,
      );
    });
    await nextFrame();
    expect(rowOf('t-1')?.style.transform).toBe('translate3d(0, 44px, 0)');

    await act(() => {
      cancelled.resolve();

      return cancelled.promise;
    });
    const todo = screen.getByRole('region', { name: 'To do' });
    await waitFor(() =>
      expect(within(todo).getAllByRole('button', { name: /^MOB-\d/ })[0]).toHaveAccessibleName(
        /^MOB-2\b/,
      ),
    );
    expect(rowOf('t-1')?.style.transform).toBe('');
    expect(rowOf('t-2')).not.toHaveAttribute('data-drag-source');
    expect(moveTicket).toHaveBeenCalledWith('MOB-2', {
      statusId: STATUS.todo,
      beforeId: 't-1',
      afterId: null,
    });
  });
});
