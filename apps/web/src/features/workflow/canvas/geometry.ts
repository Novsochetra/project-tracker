export interface Point {
  x: number;
  y: number;
}

export interface Box extends Point {
  width: number;
  height: number;
}

export interface Route {
  path: string;
  head: string;
  label: Point;
}

// Cards are this wide on the canvas; the default graph puts them WORKFLOW_STEP_SPACING apart.
export const CARD_WIDTH = 240;
// Until a card is measured.
export const CARD_HEIGHT = 132;
// Arrows leave and enter at the middle of a card's header, which stays put while its
// instructions grow.
export const PORT_Y = 22;

// A dropped or nudged card lands on this grid, so cards line up without trying.
export const GRID = 8;

export const settlePlace = ({ x, y }: Point): Point => ({
  x: Math.round(x / GRID) * GRID,
  y: Math.round(y / GRID) * GRID,
});

const FORWARD_GAP = 24;
const LANE_SPACING = 30;
const LOOP_DEPTH = 48;
const LOOP_REACH = 40;
const HEAD_LENGTH = 10;
const HEAD_HALF_WIDTH = 5;

const round = (value: number): number => Math.round(value * 10) / 10;
const pair = ({ x, y }: Point): string => `${round(x)} ${round(y)}`;

// The arrowhead's triangle, its tip on `tip`, pointing away from `from`.
export function arrowHead(tip: Point, from: Point): string {
  const length = Math.hypot(tip.x - from.x, tip.y - from.y) || 1;
  const along = { x: (tip.x - from.x) / length, y: (tip.y - from.y) / length };
  const base = { x: tip.x - along.x * HEAD_LENGTH, y: tip.y - along.y * HEAD_LENGTH };
  const side = { x: -along.y * HEAD_HALF_WIDTH, y: along.x * HEAD_HALF_WIDTH };
  const left = { x: base.x + side.x, y: base.y + side.y };
  const right = { x: base.x - side.x, y: base.y - side.y };

  return `M ${pair(tip)} L ${pair(left)} L ${pair(right)} Z`;
}

const bezierMiddle = (points: readonly [Point, Point, Point, Point]): Point => {
  const [start, first, second, end] = points;

  return {
    x: (start.x + 3 * first.x + 3 * second.x + end.x) / 8,
    y: (start.y + 3 * first.y + 3 * second.y + end.y) / 8,
  };
};

// The line stops at the arrowhead's base, so its round cap never pokes through the tip.
const stopShort = (end: Point, from: Point): Point => {
  const length = Math.hypot(end.x - from.x, end.y - from.y) || 1;

  return {
    x: end.x - ((end.x - from.x) / length) * (HEAD_LENGTH - 1),
    y: end.y - ((end.y - from.y) / length) * (HEAD_LENGTH - 1),
  };
};

function forwardRoute(from: Box, to: Box, offset: number): Route {
  const start = { x: from.x + from.width, y: from.y + PORT_Y };
  const end = { x: to.x, y: to.y + PORT_Y };
  const reach = Math.max(48, (end.x - start.x) / 2);
  const first = { x: start.x + reach, y: start.y + offset * LANE_SPACING };
  const second = { x: end.x - reach, y: end.y + offset * LANE_SPACING };
  const short = stopShort(end, second);

  return {
    path: `M ${pair(start)} C ${pair(first)} ${pair(second)} ${pair(short)}`,
    head: arrowHead(end, second),
    label: bezierMiddle([start, first, second, end]),
  };
}

// A step to the left (or too close on the right) is reached around underneath both cards.
function loopRoute(from: Box, to: Box, lane: number): Route {
  const start = { x: from.x + from.width, y: from.y + PORT_Y };
  const end = { x: to.x, y: to.y + PORT_Y };
  const floor = Math.max(from.y + from.height, to.y + to.height) + LOOP_DEPTH + lane * LANE_SPACING;
  const out = { x: start.x + LOOP_REACH, y: start.y };
  const into = { x: end.x - LOOP_REACH, y: end.y };
  const short = stopShort(end, into);
  const path = [
    `M ${pair(start)}`,
    `C ${pair(out)} ${pair({ x: out.x, y: floor })} ${pair({ x: start.x, y: floor })}`,
    `L ${pair({ x: end.x, y: floor })}`,
    `C ${pair({ x: into.x, y: floor })} ${pair(into)} ${pair(short)}`,
  ].join(' ');

  return {
    path,
    head: arrowHead(end, into),
    label: { x: (start.x + end.x) / 2, y: floor },
  };
}

export interface Slot {
  index: number;
  count: number;
}

export const isLoop = (from: Box, to: Box): boolean => to.x < from.x + from.width + FORWARD_GAP;

// Arrows between the same two steps (different actions) fan out instead of lying on each other.
export function arrowRoute(from: Box, to: Box, slot: Slot = { index: 0, count: 1 }): Route {
  if (!isLoop(from, to)) {
    return forwardRoute(from, to, slot.index - (slot.count - 1) / 2);
  }

  return loopRoute(from, to, slot.index);
}

export const contains = (box: Box, point: Point): boolean =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

// The topmost card under a point: later cards are drawn over earlier ones.
export function boxAt<T extends { id: string; box: Box }>(
  items: readonly T[],
  point: Point,
): T | undefined {
  return [...items].reverse().find((item) => contains(item.box, point));
}
