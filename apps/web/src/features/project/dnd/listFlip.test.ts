import { describe, expect, it } from 'vitest';
import { listFlip } from './listFlip';
import type { ListSnapshot } from './listSnapshot';

const snapshot = (
  groups: Record<string, number>,
  rows: Record<string, [string, number]>,
  ends: Record<string, number> = {},
): ListSnapshot => ({
  groups: new Map(Object.entries(groups)),
  rows: new Map(Object.entries(rows).map(([id, [statusId, top]]) => [id, { statusId, top }])),
  ends: new Map(Object.entries(ends)),
  away: null,
});

describe('listFlip', () => {
  it('starts a group that moved where it showed', () => {
    const flip = listFlip(
      snapshot({ todo: 100, done: 300 }, {}),
      snapshot({ todo: 100, done: 344 }, {}),
      null,
    );

    expect(Object.fromEntries(flip.groups)).toEqual({ done: -44 });
  });

  it('moves a row only by what its group did not carry it', () => {
    const before = snapshot({ done: 300 }, { a: ['done', 341], b: ['done', 385] });
    const after = snapshot({ done: 344 }, { a: ['done', 385], b: ['done', 473] });

    expect(Object.fromEntries(listFlip(before, after, null).rows)).toEqual({ b: -44 });
  });

  it('lets rows and groups new to the list enter, the skipped row aside', () => {
    const before = snapshot({ todo: 100 }, { a: ['todo', 141] });
    const after = snapshot(
      { todo: 100, triage: 200 },
      { a: ['todo', 141], n: ['todo', 185], t: ['triage', 241], s: ['todo', 229] },
    );
    const flip = listFlip(before, after, 's');

    expect(flip.enteringRows).toEqual(['n']);
    expect(flip.enteringGroups).toEqual(['triage']);
  });

  it('lets a row that changed groups enter its new one', () => {
    const before = snapshot({ todo: 100, done: 300 }, { a: ['todo', 141] });
    const after = snapshot({ todo: 100, done: 256 }, { a: ['done', 297] });

    expect(listFlip(before, after, null).enteringRows).toEqual(['a']);
  });

  it("starts each group's Show more where it showed within it", () => {
    const before = snapshot({ done: 300 }, {}, { done: 264 });
    const after = snapshot({ done: 300 }, {}, { done: 220 });

    expect(Object.fromEntries(listFlip(before, after, null).ends)).toEqual({ done: 44 });
  });
});
