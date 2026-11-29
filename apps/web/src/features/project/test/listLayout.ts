import { act, fireEvent, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { dropGroupsIn } from '../dnd/dropGroup';
import { DROP_ROW_ATTRIBUTE, dropRowsIn } from '../dnd/dropRow';
import { GROUP_END_ATTRIBUTE } from '../dnd/listRows';
import { animatedPixels } from './fakeAnimations';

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

// Where an element shows: its slide, plus a glide's offset (fakeAnimations.ts).
const offsetOf = (element: HTMLElement): number =>
  shiftOf(element) + (animatedPixels(element, 'transform') ?? 0);

const heightOf = (element: HTMLElement, natural: number): number =>
  animatedPixels(element, 'height') ?? pixels(element.style.height, natural);

const paddingOf = (end: HTMLElement): number =>
  pixels(end.style.paddingTop, 0) + (animatedPixels(end, 'paddingTop') ?? 0);

function placeEnd(section: HTMLElement, top: number, rects: Map<Element, DOMRect>): number {
  const end = section.querySelector<HTMLElement>(`[${GROUP_END_ATTRIBUTE}]`);
  if (!end) return 0;

  const padding = paddingOf(end);
  const height = padding + (end.querySelector('button') ? END_BUTTON : 0);
  const shown = top + offsetOf(section);
  rects.set(end, box(shown, height));
  end.querySelectorAll('*').forEach((child) => rects.set(child, box(shown + padding, END_BUTTON)));

  return height;
}

function placeRows(section: HTMLElement, top: number, rects: Map<Element, DOMRect>): number {
  let y = top;
  const glide = offsetOf(section);
  for (const row of dropRowsIn(section)) {
    const height = heightOf(row, ROW);
    const shown = box(y + offsetOf(row) + glide, height);
    rects.set(row, shown);
    row.querySelectorAll('*').forEach((child) => rects.set(child, shown));
    y += height;
  }

  return y - top;
}

// jsdom has no layout: stack the groups like the real list, a header, then 44px rows (or an empty
// group's zone) and what follows them. Inline heights, paddings and offsets count, as they do in
// a browser, and so does what the list's animations show (fakeAnimations.ts).
function layout(): Map<Element, DOMRect> {
  const rects = new Map<Element, DOMRect>();
  let y = LIST_TOP;
  for (const section of dropGroupsIn(document)) {
    const top = y;
    y += HEADER;
    const rows = placeRows(section, y, rects);
    y += dropRowsIn(section).length === 0 ? ZONE : rows;
    y += placeEnd(section, y, rects);
    rects.set(section, box(top + offsetOf(section), y - top));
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
  // A browser's computed padding includes what an animation adds.
  const styles = window.getComputedStyle.bind(window);
  const computed = vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    const style = styles(element);
    if (!element.hasAttribute(GROUP_END_ATTRIBUTE)) return style;

    const paddingTop = `${paddingOf(element as HTMLElement)}px`;

    return new Proxy(style, {
      get: (target, property) =>
        property === 'paddingTop' ? paddingTop : (Reflect.get(target, property) as unknown),
    });
  });

  return () => {
    spy.mockRestore();
    computed.mockRestore();
  };
}

// Where a row or Show more shows now, and how tall a row is.
export const topOf = (element: Element | null): number =>
  element?.getBoundingClientRect().top ?? NaN;

export const heightOfRow = (id: string): number =>
  document.querySelector(`[${DROP_ROW_ATTRIBUTE}="${id}"]`)?.getBoundingClientRect().height ?? NaN;

export const showMore = (statusId: string) =>
  document.querySelector(`[${GROUP_END_ATTRIBUTE}="${statusId}"] button`);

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
