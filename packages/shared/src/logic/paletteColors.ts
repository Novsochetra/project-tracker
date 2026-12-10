import { STATUS_COLORS } from '../domain/status';

const PALETTE: readonly string[] = STATUS_COLORS;

export const sameColor = (left: string, right: string): boolean =>
  left.toLowerCase() === right.toLowerCase();

export function firstUnusedColor(taken: readonly { color: string }[]): string {
  const unused = PALETTE.find((color) => !taken.some((item) => sameColor(item.color, color)));

  return unused ?? PALETTE[taken.length % PALETTE.length] ?? STATUS_COLORS[0];
}

// Gray counts as taken: a label made in passing has no one to pick its color, and a gray chip
// would read as no color at all.
export const newLabelColor = (labels: readonly { color: string }[]): string =>
  firstUnusedColor([{ color: STATUS_COLORS[0] }, ...labels]);
