import { act, fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { dropGroupsIn } from '../dnd/dropGroup';
import { DROP_ROW_ATTRIBUTE, dropRowsIn } from '../dnd/dropRow';
import { GROUP_END_ATTRIBUTE } from '../dnd/listRows';

export const HEADER = 41;
export const ROW = 44;
export const ZONE = 64;
export const GAP = 16;
export const LIST_TOP = 100;
const END_BUTTON = 40;

const box = (top: number, height: number): DOMRect => ({
  x: 16,
  y: top,
  left: 16,
  top,
  width: 600,
  height,
  right: 616,
  bottom: top + height,
  toJSON: () => ({}),
});

const pixels = (value: string, fallback: number): number =>
  value === '' ? fallback : Number.parseFloat(value);

const shiftOf = (element: HTMLElement): number =>
  Number(/translate3d\(0, (-?[\d.]+)px, 0\)/.exec(element.style.transform)?.[1] ?? 0);

function placeEnd(section: Element, top: number, rects: Map<Element, DOMRect>): number {
  const end = section.querySelector<HTMLElement>(`[${GROUP_END_ATTRIBUTE}]`);
  if (!end) return 0;

  const height = pixels(end.style.paddingTop, 0) + (end.querySelector('button') ? END_BUTTON : 0);
  rects.set(end, box(top, height));

  return height;
}

// jsdom has no layout: stack the groups like the real list, a header, then 44px rows (or an empty
// group's zone) and what follows them. Inline heights, paddings and offsets count, as they do in
// a browser.
function layout(): Map<Element, DOMRect> {
  const rects = new Map<Element, DOMRect>();
  let y = LIST_TOP;
  for (const section of dropGroupsIn(document)) {
    const top = y;
    y += HEADER;
    const rows = dropRowsIn(section);
    for (const row of rows) {
      const height = pixels(row.style.height, ROW);
      const shown = box(y + shiftOf(row), height);
      rects.set(row, shown);
      row.querySelectorAll('*').forEach((child) => rects.set(child, shown));
      y += height;
    }

    if (rows.length === 0) y += ZONE;
    y += placeEnd(section, y, rects);
    rects.set(section, box(top, y - top));
    y += GAP;
  }

  return rects;
}

export function mockListLayout(): () => void {
  const spy = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: Element,
  ) {
    return layout().get(this) ?? box(0, 0);
  });

  return () => spy.mockRestore();
}

export const rowOf = (id: string) =>
  document.querySelector<HTMLElement>(`[${DROP_ROW_ATTRIBUTE}="${id}"]`);

export const endOf = (statusId: string) =>
  document.querySelector<HTMLElement>(`[${GROUP_END_ATTRIBUTE}="${statusId}"]`);

export const rowButton = (key: string) =>
  screen.getByRole('button', { name: new RegExp(`^${key}\\b`) });

export const nextFrame = () => act(() => new Promise((resolve) => setTimeout(resolve, 40)));

export function pointer(type: string, clientY: number, pointerType = 'mouse') {
  act(() => {
    window.dispatchEvent(
      new PointerEvent(type, { pointerId: 1, pointerType, clientX: 100, clientY, bubbles: true }),
    );
  });
}

export function press(target: HTMLElement, clientY: number, pointerType = 'mouse') {
  fireEvent.pointerDown(target, {
    pointerId: 1,
    pointerType,
    button: 0,
    isPrimary: true,
    clientX: 100,
    clientY,
  });
}
