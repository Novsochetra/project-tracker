import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REDUCED_MOTION_QUERY } from './media';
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

  it('jumps without motion when motion is reduced', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === REDUCED_MOTION_QUERY }));
    revealWhileSettling(card);
    place(card, 620, 810);
    settleAfterResize();
    expect(scrolled.mock.calls).toEqual([
      [{ block: 'nearest', behavior: 'instant' }],
      [{ block: 'nearest', behavior: 'instant' }],
    ]);
  });

  it.each(['pointerdown', 'touchstart', 'wheel', 'keydown'])(
    'stops once the person takes over with a %s in the scroller',
    (type) => {
      revealWhileSettling(card);
      place(card, 620, 810);
      scroller.dispatchEvent(new Event(type));
      settleAfterResize();
      expect(scrolled).toHaveBeenCalledTimes(1);
    },
  );

  it('stops on its own after a second', () => {
    revealWhileSettling(card);
    vi.advanceTimersByTime(1000);
    place(card, 620, 810);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('while waiting, follows until a second after it settles', () => {
    const reveal = revealWhileSettling(card, true);
    vi.advanceTimersByTime(3000);
    place(card, 620, 810);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(2);

    reveal.settle();
    vi.advanceTimersByTime(800);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(100);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(3);
  });

  it('while waiting, gives up after eight seconds without settling', () => {
    revealWhileSettling(card, true);
    vi.advanceTimersByTime(7800);
    place(card, 620, 810);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(200);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(2);
  });

  it('settling after a stop starts nothing again', () => {
    const reveal = revealWhileSettling(card, true);
    reveal.stop();
    reveal.settle();
    place(card, 620, 810);
    settleAfterResize();
    expect(scrolled).toHaveBeenCalledTimes(1);
  });
});
