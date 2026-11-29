import { describe, expect, it } from 'vitest';
import type { GroupBox } from './dropTarget';
import {
  glideOffsets,
  groupsAt,
  listPlacement,
  NO_PLACEMENT,
  placedGroups,
  placedInGroups,
  shownShift,
  type ShiftGroup,
} from './listShift';

const GROUPS: ShiftGroup[] = [
  { statusId: 'todo', rowIds: ['a', 'b', 'c', 'd'] },
  { statusId: 'doing', rowIds: ['e', 'f'] },
  { statusId: 'review', rowIds: [] },
];

const shifts = (placement: { shifts: Map<string, number> }) => Object.fromEntries(placement.shifts);

describe('listPlacement', () => {
  it('shows nothing without a target', () => {
    expect(listPlacement(GROUPS, 'b', null, 44)).toBe(NO_PLACEMENT);
  });

  it('moves nothing while the ticket is over its own place', () => {
    const target = { statusId: 'todo', beforeId: 'c', afterId: 'a' };

    expect(listPlacement(GROUPS, 'b', target, 44)).toEqual({
      shifts: new Map(),
      grow: null,
      away: false,
    });
  });

  it('slides the rows it passes down its group up one slot', () => {
    const target = { statusId: 'todo', beforeId: null, afterId: 'd' };

    expect(shifts(listPlacement(GROUPS, 'b', target, 44))).toEqual({ c: -44, d: -44 });
  });

  it('slides the rows it passes up its group down one slot', () => {
    const target = { statusId: 'todo', beforeId: 'a', afterId: null };

    expect(shifts(listPlacement(GROUPS, 'c', target, 44))).toEqual({ a: 44, b: 44 });
  });

  it('folds its row away and grows the group it enters, sliding the rows after the drop', () => {
    const target = { statusId: 'doing', beforeId: 'f', afterId: 'e' };

    expect(listPlacement(GROUPS, 'b', target, 50)).toEqual({
      shifts: new Map([['f', 50]]),
      grow: 'doing',
      away: true,
    });
  });

  it('opens the slot after the last shown row of a group', () => {
    const target = { statusId: 'doing', beforeId: null, afterId: 'f' };

    expect(listPlacement(GROUPS, 'a', target, 44)).toEqual({
      shifts: new Map(),
      grow: 'doing',
      away: true,
    });
  });

  it("doesn't grow an empty group, whose drop zone is the slot", () => {
    const target = { statusId: 'review', beforeId: null, afterId: null };

    expect(listPlacement(GROUPS, 'e', target, 44)).toEqual({
      shifts: new Map(),
      grow: null,
      away: true,
    });
  });
});

const box = (statusId: string, top: number, rows: Array<[string, number]>): GroupBox => ({
  statusId,
  top,
  bottom: (rows.at(-1)?.[1] ?? top + 40) + 44,
  left: 0,
  right: 600,
  rows: rows.map(([id, rowTop]) => ({ id, top: rowTop, height: 44 })),
});

// To do: header 0–40, a 40, b 84; In progress from 144: header, e 184, f 228.
const BOXES = [
  box('todo', 0, [
    ['a', 40],
    ['b', 84],
  ]),
  box('doing', 144, [
    ['e', 184],
    ['f', 228],
  ]),
];

const tops = (groups: GroupBox[]) =>
  groups.map((group) => [group.top, group.bottom, ...group.rows.map((row) => row.top)]);

describe('placedGroups', () => {
  it('leaves the list as measured while the ticket stays in its group', () => {
    expect(placedGroups(BOXES, 'a', { grow: null, away: false }, 44)).toEqual(BOXES);
  });

  it('moves up what follows a row that folds away, and down what follows a group that grows', () => {
    expect(tops(placedGroups(BOXES, 'a', { grow: 'doing', away: true }, 44))).toEqual([
      [0, 84, 40, 40],
      [100, 272, 140, 184],
    ]);
  });

  it('cancels out below a group that grows above the row that folds', () => {
    expect(tops(placedGroups(BOXES, 'e', { grow: 'todo', away: true }, 44))).toEqual([
      [0, 172, 40, 84],
      [188, 272, 228, 228],
    ]);
  });
});

describe('groupsAt', () => {
  it('moves the groups and rows to where the list is now', () => {
    expect(tops(groupsAt(BOXES, -30))).toEqual([
      [-30, 98, 10, 54],
      [114, 242, 154, 198],
    ]);
  });
});

describe('placedInGroups', () => {
  it('gives each row its top within its group, slid and folded, without the dragged one', () => {
    const placement = { shifts: new Map([['f', 44]]), grow: 'doing', away: true };

    expect(Object.fromEntries(placedInGroups(BOXES, 'a', placement, 44))).toEqual({
      b: { statusId: 'todo', top: 40 },
      e: { statusId: 'doing', top: 40 },
      f: { statusId: 'doing', top: 128 },
    });
  });
});

describe('glideOffsets', () => {
  const at = (statusId: string, top: number) => ({ statusId, top });

  it('glides each row that moved within its group from where it showed', () => {
    const before = new Map([
      ['a', at('todo', 40)],
      ['b', at('todo', 84)],
    ]);
    const after = new Map([
      ['a', at('todo', 40)],
      ['b', at('todo', 128)],
    ]);

    expect(Object.fromEntries(glideOffsets(before, after))).toEqual({ b: -44 });
  });

  it('lets a row new to its group appear in its place', () => {
    const before = new Map([['a', at('todo', 40)]]);
    const after = new Map([
      ['a', at('doing', 84)],
      ['n', at('todo', 40)],
    ]);

    expect(glideOffsets(before, after).size).toBe(0);
  });
});

describe('shownShift', () => {
  it('reads how far a slide has got', () => {
    expect(shownShift('matrix(1, 0, 0, 1, 0, 21.5)', 44)).toBe(21.5);
    expect(shownShift('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -12, 0, 1)', -44)).toBe(-12);
    expect(shownShift('none', 44)).toBe(0);
  });

  it('falls back to the slide given for anything else', () => {
    expect(shownShift('translate3d(0, 44px, 0)', 44)).toBe(44);
    expect(shownShift('', 0)).toBe(0);
  });
});
