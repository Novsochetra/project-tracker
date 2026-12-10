import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  fitView,
  openingView,
  panelPlace,
  READABLE_ZOOM,
  reveal,
  toCanvas,
  toViewport,
  zoomAt,
  zoomAtCenter,
  zoomLabel,
  type View,
} from './view';

const viewport = { width: 900, height: 560 };
const box = (x: number, y: number, width = 240, height = 132) => ({ x, y, width, height });

describe('zoom', () => {
  it('keeps zoom between 35% and 150%', () => {
    expect(clampZoom(0.1)).toBe(0.35);
    expect(clampZoom(1.2)).toBe(1.2);
    expect(clampZoom(4)).toBe(1.5);
  });

  it('converts between canvas and viewport points', () => {
    const view: View = { x: 30, y: -10, zoom: 0.5 };
    const point = { x: 200, y: 100 };
    expect(toViewport(view, point)).toEqual({ x: 130, y: 40 });
    expect(toCanvas(view, toViewport(view, point))).toEqual(point);
  });

  it('keeps the point under the fingers still while zooming', () => {
    const view: View = { x: 40, y: 20, zoom: 1 };
    const anchor = { x: 300, y: 200 };
    const before = toCanvas(view, anchor);
    const zoomed = zoomAt(view, 1.25, anchor);
    expect(zoomed.zoom).toBe(1.25);
    expect(toCanvas(zoomed, anchor)).toEqual(before);
  });

  it('zooms on the middle of the viewport and never past its limits', () => {
    const zoomed = zoomAtCenter({ x: 100, y: 0, zoom: 1 }, 3, viewport);
    expect(zoomed.zoom).toBe(1.5);
    expect(toCanvas(zoomed, { x: 450, y: 280 })).toEqual({ x: 350, y: 280 });
    expect(zoomLabel(zoomed.zoom)).toBe('150%');
  });
});

describe('fitView', () => {
  it('centres a small graph at 100%', () => {
    const fitted = fitView([box(0, 0)], viewport);
    expect(fitted.zoom).toBe(1);
    expect(toViewport(fitted, { x: 120, y: 66 })).toEqual({ x: 450, y: 280 });
  });

  it('shrinks a wide graph to fit inside the padding', () => {
    const fitted = fitView([box(0, 0), box(1000, 0)], viewport);
    expect(fitted.zoom).toBeCloseTo((900 - 96) / 1240);
    expect(toViewport(fitted, { x: 0, y: 0 }).x).toBeCloseTo(48);
  });

  it('stops at 35% for a graph too big to fit', () => {
    expect(fitView([box(0, 0), box(5000, 0)], viewport).zoom).toBe(0.35);
  });

  it('centres the origin when there is nothing to fit', () => {
    expect(fitView([], viewport)).toEqual({ x: 450, y: 280, zoom: 1 });
  });
});

describe('openingView', () => {
  it('opens on the whole graph when it reads at 75% or more', () => {
    const boxes = [box(0, 0), box(320, 0)];
    expect(openingView(boxes, viewport)).toEqual(fitView(boxes, viewport));
  });

  it('opens a wide graph at 75% from its first step, centred top to bottom', () => {
    const boxes = [box(0, 40), box(1600, 40)];
    const opened = openingView(boxes, viewport);
    expect(opened.zoom).toBe(READABLE_ZOOM);
    expect(toViewport(opened, { x: 0, y: 40 + 66 })).toEqual({ x: 24, y: 280 });
  });

  it('centres the origin when there is nothing to open on', () => {
    expect(openingView([], viewport)).toEqual({ x: 450, y: 280, zoom: 1 });
  });
});

describe('reveal', () => {
  const view: View = { x: 0, y: 0, zoom: 1 };

  it('leaves a card in sight where it is', () => {
    expect(reveal(view, box(100, 100), viewport)).toEqual(view);
  });

  it('pans the least it takes to bring a card in', () => {
    expect(reveal(view, box(800, 0), viewport)).toEqual({ x: -164, y: 24, zoom: 1 });
    expect(reveal(view, box(-50, 100), viewport)).toEqual({ x: 74, y: 0, zoom: 1 });
  });
});

describe('panelPlace', () => {
  const panel = { width: 248, height: 292 };

  it('opens a panel centred under the point', () => {
    expect(panelPlace({ x: 400, y: 100 }, panel, viewport)).toEqual({ x: 276, y: 112 });
  });

  it('opens it above the point when it would run off the bottom', () => {
    expect(panelPlace({ x: 400, y: 500 }, panel, viewport)).toEqual({ x: 276, y: 196 });
  });

  it('keeps it inside the edges', () => {
    expect(panelPlace({ x: 10, y: 100 }, panel, viewport).x).toBe(8);
    expect(panelPlace({ x: 890, y: 100 }, panel, viewport).x).toBe(900 - 248 - 8);
  });
});
