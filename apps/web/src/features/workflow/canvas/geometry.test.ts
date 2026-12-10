import { describe, expect, it } from 'vitest';
import {
  arrowHead,
  arrowRoute,
  boxAt,
  CARD_HEIGHT,
  CARD_WIDTH,
  isLoop,
  PORT_Y,
  selfRoute,
  settlePlace,
  type Box,
} from './geometry';

const card = (x: number, y = 0): Box => ({ x, y, width: CARD_WIDTH, height: CARD_HEIGHT });

const numbersIn = (path: string): number[] =>
  path
    .split(/[^\d.-]+/)
    .filter(Boolean)
    .map(Number);

describe('settlePlace', () => {
  it('lands a card on the 8px grid', () => {
    expect(settlePlace({ x: 13, y: -3.5 })).toEqual({ x: 16, y: -0 });
    expect(settlePlace({ x: 11.9, y: 20 })).toEqual({ x: 8, y: 24 });
  });
});

describe('arrowHead', () => {
  it('puts the tip on the point and the base back along the line', () => {
    expect(arrowHead({ x: 100, y: 50 }, { x: 0, y: 50 })).toBe('M 100 50 L 90 55 L 90 45 Z');
  });

  it('still draws when the line has no length', () => {
    expect(arrowHead({ x: 5, y: 5 }, { x: 5, y: 5 })).toMatch(/^M 5 5 L .* Z$/);
  });
});

describe('arrowRoute', () => {
  it('runs a forward arrow from the right port to the left port', () => {
    const route = arrowRoute(card(0), card(320));
    const [startX, startY] = numbersIn(route.path);
    expect([startX, startY]).toEqual([CARD_WIDTH, PORT_Y]);
    expect(route.head.startsWith(`M 320 ${PORT_Y}`)).toBe(true);
    expect(route.label).toEqual({ x: 280, y: PORT_Y });
  });

  it('fans arrows that share both ends', () => {
    const first = arrowRoute(card(0), card(320), { index: 0, count: 2 });
    const second = arrowRoute(card(0), card(320), { index: 1, count: 2 });
    expect(first.label.y).toBeLessThan(PORT_Y);
    expect(second.label.y).toBeGreaterThan(PORT_Y);
    expect(first.label.y + second.label.y).toBeCloseTo(2 * PORT_Y);
  });

  it('takes an arrow back to the left around underneath both cards', () => {
    const from = card(640, 0);
    const to = card(0, 40);
    expect(isLoop(from, to)).toBe(true);

    const shallow = arrowRoute(from, to, { index: 0, count: 1 });
    const deeper = arrowRoute(from, to, { index: 1, count: 1 });
    expect(shallow.label.y).toBeGreaterThan(40 + CARD_HEIGHT);
    expect(deeper.label.y).toBeGreaterThan(shallow.label.y);
    expect(shallow.head.startsWith(`M 0 ${40 + PORT_Y}`)).toBe(true);
  });

  it('loops round a step too close on the right to curve into', () => {
    expect(isLoop(card(0), card(CARD_WIDTH + 8))).toBe(true);
    expect(isLoop(card(0), card(CARD_WIDTH + 80))).toBe(false);
  });
});

describe('selfRoute', () => {
  it('loops over the top right of its card and comes down onto it', () => {
    const route = selfRoute(card(320, 100));
    const [startX, startY] = numbersIn(route.path);
    expect([startX, startY]).toEqual([320 + CARD_WIDTH, 100 + PORT_Y]);
    expect(route.head).toMatch(/^M 488 100 /);
    expect(route.label.y).toBeLessThan(100);
    expect(selfRoute(card(320, 100), 1).label.y).toBeLessThan(route.label.y);
  });
});

describe('route extents', () => {
  const contains = (outer: Box, inner: Box) =>
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height;

  it('cover the chip and the line, past the cards for a loop', () => {
    const from = card(640);
    const loop = arrowRoute(from, card(0));
    expect(loop.extent.y + loop.extent.height).toBeGreaterThan(CARD_HEIGHT + 48);
    expect(loop.extent.x + loop.extent.width).toBeGreaterThan(640 + CARD_WIDTH);
    expect(
      contains(loop.extent, {
        x: loop.label.x - 100,
        y: loop.label.y - 16,
        width: 200,
        height: 32,
      }),
    ).toBe(true);

    const stay = selfRoute(from);
    expect(stay.extent.y).toBeLessThan(stay.label.y - 15);
    expect(stay.extent.x + stay.extent.width).toBeGreaterThan(640 + CARD_WIDTH + 20);
  });
});

describe('boxAt', () => {
  it('finds the topmost card under a point', () => {
    const items = [
      { id: 'under', box: card(0) },
      { id: 'over', box: card(100) },
    ];
    expect(boxAt(items, { x: 150, y: 10 })?.id).toBe('over');
    expect(boxAt(items, { x: 50, y: 10 })?.id).toBe('under');
    expect(boxAt(items, { x: 50, y: 500 })).toBeUndefined();
  });
});
