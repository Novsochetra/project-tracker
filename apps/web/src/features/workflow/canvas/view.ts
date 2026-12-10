import type { Box, Point } from './geometry';

// A point on the canvas shows at `canvas * zoom + (x, y)` in the viewport.
export interface View {
  x: number;
  y: number;
  zoom: number;
}

export interface Size {
  width: number;
  height: number;
}

export const ZOOM_MIN = 0.35;
export const ZOOM_MAX = 1.5;
export const ZOOM_STEP = 1.25;
// Below this a card's text is too small to read, so the canvas never opens further out.
export const READABLE_ZOOM = 0.75;
const FIT_PADDING = 48;
const OPEN_INSET = 24;

export const clampZoom = (zoom: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

export const toCanvas = (view: View, point: Point): Point => ({
  x: (point.x - view.x) / view.zoom,
  y: (point.y - view.y) / view.zoom,
});

export const toViewport = (view: View, point: Point): Point => ({
  x: point.x * view.zoom + view.x,
  y: point.y * view.zoom + view.y,
});

// Zooms while the canvas point under `anchor` (a viewport point) stays under it.
export function zoomAt(view: View, zoom: number, anchor: Point): View {
  const next = clampZoom(zoom);
  const fixed = toCanvas(view, anchor);

  return { x: anchor.x - fixed.x * next, y: anchor.y - fixed.y * next, zoom: next };
}

export const zoomAtCenter = (view: View, zoom: number, viewport: Size): View =>
  zoomAt(view, zoom, { x: viewport.width / 2, y: viewport.height / 2 });

export function boundsOf(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;

  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));

  return { x: left, y: top, width: right - left, height: bottom - top };
}

// Frames the graph, centred, never closer than 100% (a small graph stays its size) nor further
// than the smallest zoom.
export function fitView(boxes: readonly Box[], viewport: Size): View {
  const bounds = boundsOf(boxes);
  if (!bounds) return { x: viewport.width / 2, y: viewport.height / 2, zoom: 1 };

  const room = {
    width: Math.max(1, viewport.width - 2 * FIT_PADDING),
    height: Math.max(1, viewport.height - 2 * FIT_PADDING),
  };
  const zoom = clampZoom(Math.min(1, room.width / bounds.width, room.height / bounds.height));
  const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };

  return {
    x: viewport.width / 2 - center.x * zoom,
    y: viewport.height / 2 - center.y * zoom,
    zoom,
  };
}

// The canvas opens on the whole graph when it reads at that size, else at a readable size from its
// first step, centred top to bottom: the rest is a pan away.
export function openingView(boxes: readonly Box[], viewport: Size): View {
  const fitted = fitView(boxes, viewport);
  const bounds = boundsOf(boxes);
  if (!bounds || fitted.zoom >= READABLE_ZOOM) return fitted;

  const zoom = READABLE_ZOOM;

  return {
    x: OPEN_INSET - bounds.x * zoom,
    y: viewport.height / 2 - (bounds.y + bounds.height / 2) * zoom,
    zoom,
  };
}

function shiftInto(start: number, length: number, room: number, margin: number): number {
  if (length + 2 * margin > room || start < margin) return margin - start;

  if (start + length > room - margin) return room - margin - (start + length);

  return 0;
}

// Pans the least it takes to bring a card into sight, as a new step or a nudged card needs.
export function reveal(view: View, box: Box, viewport: Size, margin = 24): View {
  const shown = toViewport(view, box);
  const width = box.width * view.zoom;
  const height = box.height * view.zoom;

  return {
    ...view,
    x: view.x + shiftInto(shown.x, width, viewport.width, margin),
    y: view.y + shiftInto(shown.y, height, viewport.height, margin),
  };
}

const EDGE = 8;

// The arrow editor's size, which panelPlace keeps inside the canvas; its CSS draws it this wide.
export const ARROW_EDITOR_SIZE: Size = { width: 248, height: 292 };

// Where a panel opened at a viewport point goes: centred under it, or above it when it would run
// past the bottom, and always inside the viewport.
export function panelPlace(at: Point, panel: Size, viewport: Size, gap = 12): Point {
  const widest = Math.max(EDGE, viewport.width - panel.width - EDGE);
  const x = Math.min(Math.max(EDGE, at.x - panel.width / 2), widest);
  const below = at.y + gap;
  const fits = below + panel.height <= viewport.height - EDGE;
  const y = fits ? below : Math.max(EDGE, at.y - gap - panel.height);

  return { x, y };
}

export const zoomLabel = (zoom: number): string => `${Math.round(zoom * 100)}%`;
