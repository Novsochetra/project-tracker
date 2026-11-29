import { describe, expect, it } from 'vitest';
import { listItem, STATUS, statuses } from '../../api/test/fixtures';
import {
  buildColumns,
  buildGroups,
  groupRiseDelay,
  groupRows,
  nextStatus,
  pinDragged,
  revealedRowDelay,
  type GroupsInput,
} from './buildGroups';

const tickets = [
  listItem(1, STATUS.todo, 1000, { title: 'Fix login' }),
  listItem(2, STATUS.todo, 0, { title: 'Crash on rotate' }),
  listItem(3, STATUS.review, 0, { title: 'Cache avatars' }),
  listItem(4, STATUS.done, 0, { title: 'Push notifications' }),
];

const input = (patch: Partial<GroupsInput> = {}): GroupsInput => ({
  statuses,
  tickets,
  filter: 'all',
  query: '',
  dragging: false,
  ...patch,
});

const shape = (groups: ReturnType<typeof buildGroups>) =>
  groups.map((group) => [group.status.name, group.tickets.map((ticket) => ticket.key)]);

describe('buildGroups', () => {
  it('lists non-empty groups in status order with tickets by rank', () => {
    expect(shape(buildGroups(input()))).toEqual([
      ['To do', ['MOB-2', 'MOB-1']],
      ['Need review', ['MOB-3']],
      ['Done', ['MOB-4']],
    ]);
  });

  it('follows the status positions, not the list order', () => {
    const reordered = statuses.map((status) =>
      status.id === STATUS.done ? { ...status, position: -1 } : status,
    );
    expect(buildGroups(input({ statuses: reordered }))[0]?.status.name).toBe('Done');
  });

  it("shows only the picked status's group for its tab", () => {
    expect(shape(buildGroups(input({ filter: STATUS.todo })))).toEqual([
      ['To do', ['MOB-2', 'MOB-1']],
    ]);
    expect(shape(buildGroups(input({ filter: STATUS.done })))).toEqual([['Done', ['MOB-4']]]);
    expect(buildGroups(input({ filter: STATUS.progress }))).toEqual([]);
  });

  it('shows a custom status like any other', () => {
    const blocked = { ...statuses[0]!, id: 's-blocked', name: 'Blocked', position: 9 };
    const withBlocked = [...statuses, blocked];
    const stuck = listItem(5, 's-blocked', 0, { title: 'Waiting on design' });
    expect(
      shape(buildGroups(input({ statuses: withBlocked, tickets: [...tickets, stuck] }))).map(
        ([name]) => name,
      ),
    ).toEqual(['To do', 'Need review', 'Done', 'Blocked']);
    expect(
      shape(
        buildGroups(
          input({ statuses: withBlocked, tickets: [...tickets, stuck], filter: 's-blocked' }),
        ),
      ),
    ).toEqual([['Blocked', ['MOB-5']]]);
  });

  it('shows every group again when the picked status was deleted', () => {
    const left = statuses.filter((status) => status.id !== STATUS.progress);
    expect(shape(buildGroups(input({ statuses: left, filter: STATUS.progress })))).toEqual(
      shape(buildGroups(input({ statuses: left }))),
    );
  });

  it('combines a status tab with the search', () => {
    expect(shape(buildGroups(input({ filter: STATUS.todo, query: 'crash' })))).toEqual([
      ['To do', ['MOB-2']],
    ]);
    expect(buildGroups(input({ filter: STATUS.todo, query: 'mob-3' }))).toEqual([]);
  });

  it('searches titles and keys', () => {
    expect(shape(buildGroups(input({ query: 'mob-3' })))).toEqual([['Need review', ['MOB-3']]]);
    expect(shape(buildGroups(input({ query: 'CRASH' })))).toEqual([['To do', ['MOB-2']]]);
    expect(buildGroups(input({ query: 'zzz' }))).toEqual([]);
  });

  it('shows every visible group while dragging, even empty ones', () => {
    expect(buildGroups(input({ dragging: true })).map((group) => group.status.name)).toEqual([
      'To do',
      'In progress',
      'Need review',
      'Reviewed',
      'Done',
    ]);
    expect(
      buildGroups(input({ dragging: true, filter: STATUS.reviewed })).map(
        (group) => group.status.name,
      ),
    ).toEqual(['Reviewed']);
  });
});

describe('buildColumns', () => {
  it('keeps a column for every status the tab shows, empty or not', () => {
    expect(shape(buildColumns(input()))).toEqual([
      ['To do', ['MOB-2', 'MOB-1']],
      ['In progress', []],
      ['Need review', ['MOB-3']],
      ['Reviewed', []],
      ['Done', ['MOB-4']],
    ]);
    expect(shape(buildColumns(input({ filter: STATUS.done })))).toEqual([['Done', ['MOB-4']]]);
    expect(shape(buildColumns(input({ filter: STATUS.reviewed })))).toEqual([['Reviewed', []]]);
  });

  it('narrows every column to the search without dropping any', () => {
    expect(shape(buildColumns(input({ query: 'crash' })))).toEqual([
      ['To do', ['MOB-2']],
      ['In progress', []],
      ['Need review', []],
      ['Reviewed', []],
      ['Done', []],
    ]);
    expect(shape(buildColumns(input({ filter: STATUS.review, query: 'crash' })))).toEqual([
      ['Need review', []],
    ]);
  });
});

describe('nextStatus', () => {
  it('is the following status in order, and none after the last', () => {
    expect(nextStatus(statuses, STATUS.todo)?.name).toBe('In progress');
    expect(nextStatus(statuses, STATUS.reviewed)?.name).toBe('Done');
    expect(nextStatus(statuses, STATUS.done)).toBeNull();
    expect(nextStatus(statuses, 'missing')).toBeNull();
  });
});

describe('rise delays', () => {
  it('staggers groups by 40ms, capped at 12', () => {
    expect(groupRiseDelay(0)).toBe(0);
    expect(groupRiseDelay(2)).toBe(80);
    expect(groupRiseDelay(30)).toBe(480);
  });

  it('staggers only the rows that Show more reveals', () => {
    expect(revealedRowDelay(4, 7)).toBeNull();
    expect(revealedRowDelay(5, 6)).toBeNull();
    expect(revealedRowDelay(5, 7)).toBe(0);
    expect(revealedRowDelay(6, 7)).toBe(18);
  });
});

describe('groupRows', () => {
  const group = [1, 2, 3].map((num) => listItem(num, STATUS.done, num * 1000));
  const rows = (kept: ReadonlySet<string> | null) =>
    groupRows(group, group.slice(0, 2), kept).map(({ ticket, leaving }) => [ticket.id, leaving]);

  it('draws the rows the group shows', () => {
    expect(rows(null)).toEqual([
      ['t-1', false],
      ['t-2', false],
    ]);
  });

  it('keeps a row shown at the drop that the group now hides, leaving', () => {
    expect(rows(new Set(['t-2', 't-3']))).toEqual([
      ['t-1', false],
      ['t-2', false],
      ['t-3', true],
    ]);
  });
});

describe('pinDragged', () => {
  const list = [listItem(1, STATUS.todo, 0), listItem(2, STATUS.todo, 1000)];
  const [dragged] = list;

  it('leaves the list alone while the dragged ticket is where the drag began', () => {
    expect(pinDragged(list, dragged ?? null)).toBe(list);
    expect(pinDragged(list, null)).toBe(list);
  });

  it('draws a ticket moved meanwhile where the drag began', () => {
    const moved = list.map((ticket) =>
      ticket.id === 't-1' ? { ...ticket, statusId: STATUS.done, rank: 5, title: 'New' } : ticket,
    );
    const [pinned] = pinDragged(moved, dragged ?? null);

    expect(pinned).toMatchObject({ id: 't-1', statusId: STATUS.todo, rank: 0, title: 'New' });
  });

  it('draws no ticket that left the board', () => {
    const left = list.slice(1);

    expect(pinDragged(left, dragged ?? null)).toBe(left);
  });
});
