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
  // What the line, its head and its chip cover, so Fit frames all of it.
  extent: Box;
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
const SELF_RISE = 36;
const SELF_REACH = 28;
const SELF_SPAN = 72;
const SELF_CORNER = 12;
// Half a chip at its widest (its CSS caps it at 200px) and at its height.
const CHIP_HALF = { x: 100, y: 16 };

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

// Bézier curves stay inside their control points, so these bound the whole line.
function extentOf(points: readonly Point[], label: Point): Box {
  const xs = [...points.map((point) => point.x), label.x - CHIP_HALF.x, label.x + CHIP_HALF.x];
  const ys = [...points.map((point) => point.y), label.y - CHIP_HALF.y, label.y + CHIP_HALF.y];
  const left = Math.min(...xs);
  const top = Math.min(...ys);

  return { x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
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
  const label = bezierMiddle([start, first, second, end]);

  return {
    path: `M ${pair(start)} C ${pair(first)} ${pair(second)} ${pair(short)}`,
    head: arrowHead(end, second),
    label,
    extent: extentOf([start, first, second, end], label),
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
  const label = { x: (start.x + end.x) / 2, y: floor };
  const corners = [{ x: out.x, y: floor }, { x: into.x, y: floor }, out, into];

  return {
    path,
    head: arrowHead(end, into),
    label,
    extent: extentOf([start, end, ...corners], label),
  };
}

// An arrow back to its own step: a small loop out of the output port, over the card's top right
// and down onto it, a lane higher for each more.
export function selfRoute(box: Box, lane = 0): Route {
  const start = { x: box.x + box.width, y: box.y + PORT_Y };
  const end = { x: box.x + box.width - SELF_SPAN, y: box.y };
  const top = box.y - SELF_RISE - lane * LANE_SPACING;
  const reach = start.x + SELF_REACH;
  const above = { x: end.x, y: top };
  const path = [
    `M ${pair(start)}`,
    `C ${pair({ x: reach, y: start.y })} ${pair({ x: reach, y: top })} ${pair({ x: start.x - SELF_CORNER, y: top })}`,
    `L ${pair({ x: end.x + SELF_CORNER, y: top })}`,
    `Q ${pair(above)} ${pair({ x: end.x, y: top + SELF_CORNER })}`,
    `L ${pair(stopShort(end, above))}`,
  ].join(' ');
  const label = { x: (start.x + end.x) / 2, y: top };

  return {
    path,
    head: arrowHead(end, above),
    label,
    extent: extentOf([start, end, above, { x: reach, y: top }], label),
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
