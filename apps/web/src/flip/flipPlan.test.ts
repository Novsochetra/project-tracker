import { describe, expect, it } from 'vitest';
import { planFlip, type FlipBefore, type Place, type Span } from './flipPlan';

const VIEW: Span = { top: 0, bottom: 600 };

const place = (top: number, extra: Partial<Place> = {}): Place => ({
  top,
  left: 16,
  width: 343,
  height: 44,
  opacity: 1,
  box: null,
  isBox: false,
  ...extra,
});

const row = (top: number, extra: Partial<Place> = {}) => place(top, { box: 'card', ...extra });

const before = (places: Record<string, Place>, ghosts: Record<string, Place> = {}): FlipBefore => ({
  places: new Map(Object.entries(places)),
  ghosts: new Map(Object.entries(ghosts)),
  view: VIEW,
});

const after = (places: Record<string, Place>) => ({
  places: new Map(Object.entries(places)),
  view: VIEW,
});

describe('planFlip', () => {
  it('glides a kept row from where it showed, and lets the rest stay', () => {
    const plan = planFlip(
      before({ one: place(100), two: place(144) }),
      after({ one: place(100), two: place(100) }),
      false,
    );

    expect(plan.glides).toEqual([{ key: 'two', dx: 0, dy: 44, fromOpacity: 1, fromHeight: null }]);
    expect(plan.enters).toEqual([]);
  });

  it('fades in a new row and leaves a copy of a gone one where it was', () => {
    const gone = place(144);
    const plan = planFlip(
      before({ one: place(100), two: gone }),
      after({ one: place(100), three: place(144) }),
      false,
    );

    expect(plan.enters).toEqual([{ key: 'three', fromOpacity: 0 }]);
    expect(plan.leaves).toEqual([{ key: 'two', place: gone }]);
  });

  it('resizes a box and carries its rows, which glide only by what their box does not', () => {
    const card = (top: number, height: number) => place(top, { height, isBox: true });
    const plan = planFlip(
      before({ card: card(100, 132), one: row(100), two: row(144) }),
      // The card moved down 30 under a new label; row two also moved up a slot in it.
      after({ card: card(130, 88), one: row(130), two: row(130) }),
      false,
    );

    expect(plan.glides).toEqual([
      { key: 'card', dx: 0, dy: -30, fromOpacity: 1, fromHeight: 132 },
      { key: 'two', dx: 0, dy: 44, fromOpacity: 1, fromHeight: null },
    ]);
    expect(plan.shifts.get('card')).toEqual({ dx: 0, dy: -30 });
  });

  it('never copies a box', () => {
    const plan = planFlip(before({ card: place(100, { isBox: true }) }), after({}), false);

    expect(plan.leaves).toEqual([]);
  });

  it('starts a row mid-fade from the opacity it showed, so a quick keystroke never flashes it', () => {
    const plan = planFlip(
      before({ one: place(100, { opacity: 0.4 }) }),
      after({ one: place(100) }),
      false,
    );

    expect(plan.glides).toEqual([{ key: 'one', dx: 0, dy: 0, fromOpacity: 0.4, fromHeight: null }]);
  });

  it('takes a row back from its fading copy, from where and how faint the copy showed', () => {
    const plan = planFlip(
      before({}, { one: place(144, { opacity: 0.5 }) }),
      after({ one: place(100) }),
      false,
    );

    expect(plan.dropGhosts).toEqual(['one']);
    expect(plan.glides).toEqual([
      { key: 'one', dx: 0, dy: 44, fromOpacity: 0.5, fromHeight: null },
    ]);
  });

  it('brings in a row from off screen as new rather than flying it across the list', () => {
    const plan = planFlip(before({ far: place(2000) }), after({ far: place(100) }), false);

    expect(plan.glides).toEqual([]);
    expect(plan.enters).toEqual([{ key: 'far', fromOpacity: 0 }]);
  });

  it('fades out a row that moves off screen where it was, and leaves rows off screen alone', () => {
    const shown = place(100);
    const plan = planFlip(
      before({ shown, hidden: place(900) }),
      after({ shown: place(1200), hidden: place(1300) }),
      false,
    );

    expect(plan.leaves).toEqual([{ key: 'shown', place: shown }]);
    expect(plan.glides).toEqual([]);
    expect(plan.enters).toEqual([]);
  });

  it('swaps slides for fades with reduced motion: a moved row fades out there and in here', () => {
    const card = (height: number) => place(100, { height, isBox: true });
    const plan = planFlip(
      before({ card: card(132), one: row(144), two: row(188) }),
      after({ card: card(88), one: row(100), three: row(144) }),
      true,
    );

    expect(plan.glides).toEqual([]);
    expect(plan.enters).toEqual([
      { key: 'one', fromOpacity: 0 },
      { key: 'three', fromOpacity: 0 },
    ]);
    expect(plan.leaves.map((leave) => [leave.key, leave.place.top])).toEqual([
      ['one', 144],
      ['two', 188],
    ]);
  });

  it('goes on with a fade under reduced motion where a row stays put', () => {
    const plan = planFlip(
      before({ one: place(100, { opacity: 0.5 }) }),
      after({ one: place(100) }),
      true,
    );

    expect(plan.glides).toEqual([{ key: 'one', dx: 0, dy: 0, fromOpacity: 0.5, fromHeight: null }]);
  });
});
