import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isWhollyIn, revealWhileSettling } from './revealWhileSettling';

const resized = new Set<() => void>();

class FakeResizeObserver {
  constructor(private readonly callback: () => void) {}

  observe() {
    resized.add(this.callback);
  }

  disconnect() {
    resized.delete(this.callback);
  }
}

const place = (element: Element, top: number, bottom: number) =>
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ top, bottom } as DOMRect);

let scroller: HTMLDivElement;
let card: HTMLDivElement;
const scrolled = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  resized.clear();
  scrolled.mockClear();
  scroller = document.createElement('div');
  scroller.style.overflowY = 'auto';
  card = document.createElement('div');
  card.scrollIntoView = scrolled;
  scroller.append(card);
  document.body.append(scroller);
  place(scroller, 100, 700);
  place(card, 500, 690);
});

afterEach(() => {
  scroller.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const settleAfterResize = () => {
  resized.forEach((callback) => callback());
  vi.advanceTimersByTime(150);
};

describe('isWhollyIn', () => {
  it('takes a box inside the view, or a pixel past its edges', () => {
    expect(isWhollyIn({ top: 100, bottom: 700 }, { top: 100, bottom: 700 })).toBe(true);
    expect(isWhollyIn({ top: 99.5, bottom: 700.5 }, { top: 100, bottom: 700 })).toBe(true);
  });

  it('refuses a box cut by either edge', () => {
    expect(isWhollyIn({ top: 90, bottom: 300 }, { top: 100, bottom: 700 })).toBe(false);
    expect(isWhollyIn({ top: 600, bottom: 740 }, { top: 100, bottom: 700 })).toBe(false);
  });
});

describe('revealWhileSettling', () => {
  it('scrolls the element in, and leaves it once it stays in sight', () => {
    revealWhileSettling(card);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
  });

  it('scrolls it in again once its surroundings settle with it cut off', () => {
    revealWhileSettling(card);
    place(card, 620, 810);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('waits for a running scroll to end before it looks', () => {
    revealWhileSettling(card);
    place(card, 620, 810);
    for (let frame = 0; frame < 10; frame += 1) {
      scroller.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(16);
    }

    expect(scrolled).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(150);
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('stops once the person touches the scroller, or after a second', () => {
    revealWhileSettling(card);
    place(card, 620, 810);
    scroller.dispatchEvent(new Event('pointerdown'));
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(1);

    revealWhileSettling(card);
    vi.advanceTimersByTime(1000);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(2);
  });
});
