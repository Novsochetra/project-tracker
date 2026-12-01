import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FLIP_HOLD_MS } from './flipHold';
import { FlipFrame, FlipGhosts } from './FlipFrame';

const ROW = 44;
const CARD_TOP = 50;

interface Played {
  id: string;
  target: Element;
  keyframes: Keyframe[];
  cancelled: boolean;
  cancel: () => void;
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
}

let played: Played[] = [];
const saved = {
  animate: Element.prototype.animate,
  getAnimations: Element.prototype.getAnimations,
  rect: Element.prototype.getBoundingClientRect,
  matchMedia: window.matchMedia,
};

const rect = (top: number, height: number) =>
  ({ top, bottom: top + height, left: 0, right: 375, width: 375, height }) as DOMRect;

const rowTop = (row: Element) => CARD_TOP + [...row.parentElement!.children].indexOf(row) * ROW;

// jsdom lays nothing out: rows stack 44px apart in a card at 50, as the page would draw them.
function layout(this: Element): DOMRect {
  if (this.classList.contains('frame')) return rect(0, 600);
  if (this.hasAttribute('data-flip-box')) {
    return rect(CARD_TOP, this.querySelectorAll('li').length * ROW);
  }

  if (this.matches('[data-flip-box] > [data-flip-ghosts]')) return rect(CARD_TOP, 0);
  if (this.matches('li')) return rect(rowTop(this), ROW);
  if (this instanceof HTMLElement && this.hasAttribute('data-flip-ghost')) {
    const layerTop = this.closest('[data-flip-box]') ? CARD_TOP : 0;

    return rect(layerTop + Number.parseFloat(this.style.top), ROW);
  }

  return rect(0, 0);
}

function play(
  this: Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
  options?: number | KeyframeAnimationOptions,
) {
  const animation: Played = {
    id: typeof options === 'object' ? (options.id ?? '') : '',
    target: this,
    keyframes: keyframes as Keyframe[],
    cancelled: false,
    cancel() {
      animation.cancelled = true;
      animation.oncancel?.();
    },
    onfinish: null,
    oncancel: null,
  };
  played.push(animation);

  return animation as unknown as Animation;
}

function running(this: Element, options?: GetAnimationsOptions): Animation[] {
  const mine = (one: Played) =>
    one.target === this || (options?.subtree === true && this.contains(one.target));

  return played.filter((one) => !one.cancelled && mine(one)) as unknown as Animation[];
}

const reducedMotion = (on: boolean) => {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes('reduce'),
  })) as unknown as typeof window.matchMedia;
};

beforeEach(() => {
  played = [];
  Element.prototype.getBoundingClientRect = layout;
  Element.prototype.getAnimations = running;
  Element.prototype.animate = play;
});

afterEach(() => {
  Element.prototype.animate = saved.animate;
  Element.prototype.getAnimations = saved.getAnimations;
  Element.prototype.getBoundingClientRect = saved.rect;
  window.matchMedia = saved.matchMedia;
  vi.useRealTimers();
});

function List({ keys, hold = false }: { keys: string[]; hold?: boolean }) {
  return (
    <FlipFrame className="frame" watch={[keys.join()]} hold={hold}>
      <div data-flip="card" data-flip-box="">
        <FlipGhosts />
        <ul>
          {keys.map((key) => (
            <li key={key} id={`row-${key}`} data-flip={key}>
              {key}
            </li>
          ))}
        </ul>
      </div>
    </FlipFrame>
  );
}

const on = (key: string, id = 'flip-glide') =>
  played.find((one) => one.id === id && one.target.getAttribute('data-flip') === key);

const ghosts = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>('[data-flip-ghost]'),
];

describe('FlipFrame', () => {
  it('glides kept rows from where they were and resizes their card', () => {
    const { rerender } = render(<List keys={['a', 'b', 'c']} />);
    rerender(<List keys={['c', 'a']} />);

    expect(on('c')?.keyframes[0]).toMatchObject({ transform: 'translate3d(0px, 88px, 0)' });
    expect(on('a')?.keyframes[0]).toMatchObject({ transform: 'translate3d(0px, -44px, 0)' });
    expect(on('card')?.keyframes).toMatchObject([{ height: '132px' }, { height: '88px' }]);
  });

  it('leaves a quiet copy of a gone row fading out where it was, then removes it', () => {
    const { container, rerender } = render(<List keys={['a', 'b', 'c']} />);
    rerender(<List keys={['c', 'a']} />);

    const [ghost] = ghosts(container);
    expect(ghost).toHaveTextContent('b');
    expect(ghost!.style.top).toBe(`${ROW}px`);
    // Nothing reaches it: no screen reader, tap or focus, and no id for aria-activedescendant.
    expect(ghost!.closest('[aria-hidden="true"]')).toHaveAttribute('inert');
    expect(ghost!.querySelector('[data-flip], [id]')).toBeNull();
    expect(container.querySelectorAll('#row-b')).toHaveLength(0);
    const fade = played.find((one) => one.target === ghost);
    expect(fade?.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);

    fade!.onfinish!();
    expect(ghosts(container)).toEqual([]);
  });

  it('fades in a new row', () => {
    const { rerender } = render(<List keys={['a']} />);
    rerender(<List keys={['a', 'b']} />);

    expect(on('b', 'flip-enter')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
  });

  it('holds copies while it waits, then lets a row that comes back glide from its copy', () => {
    const { container, rerender } = render(<List keys={['a', 'b']} />);
    rerender(<List keys={[]} hold />);

    expect(ghosts(container).map((ghost) => ghost.style.opacity)).toEqual(['1', '1']);
    expect(played.filter((one) => one.id === 'flip-leave')).toEqual([]);

    rerender(<List keys={['b']} />);
    expect(ghosts(container).map((ghost) => ghost.textContent)).toEqual(['a']);
    expect(on('b')?.keyframes[0]).toMatchObject({ transform: 'translate3d(0px, 44px, 0)' });
    expect(played.find((one) => one.id === 'flip-leave')?.target).toHaveTextContent('a');
  });

  it('lets held copies fade once the hold runs out', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(<List keys={['a', 'b']} />);
    rerender(<List keys={[]} hold />);
    vi.advanceTimersByTime(FLIP_HOLD_MS);

    const fades = played.filter((one) => one.id === 'flip-leave');
    expect(fades.map((one) => one.target)).toEqual(ghosts(container));
    expect(ghosts(container).map((ghost) => ghost.style.opacity)).toEqual(['0', '0']);
  });

  it('stops what still moves when a change lands mid-motion, and starts from there', () => {
    const { rerender } = render(<List keys={['a', 'b', 'c']} />);
    rerender(<List keys={['c', 'b', 'a']} />);
    const first = on('c')!;
    rerender(<List keys={['a', 'b', 'c']} />);

    expect(first.cancelled).toBe(true);
    expect(played.filter((one) => one.id === 'flip-glide' && !one.cancelled)).toHaveLength(2);
  });

  it('with reduced motion, fades a moved row out there and in here, its copy over everything', () => {
    reducedMotion(true);
    const { container, rerender } = render(<List keys={['a', 'b']} />);
    rerender(<List keys={['b']} />);

    expect(played.filter((one) => one.id === 'flip-glide')).toEqual([]);
    expect(on('b', 'flip-enter')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    const copies = ghosts(container);
    expect(copies.map((ghost) => ghost.textContent).sort()).toEqual(['a', 'b']);
    for (const ghost of copies) expect(ghost.closest('[data-flip-box]')).toBeNull();
  });

  it('changes at once where there are no Web Animations', () => {
    Reflect.deleteProperty(Element.prototype, 'animate');
    const { container, rerender } = render(<List keys={['a', 'b']} />);
    rerender(<List keys={['b']} />);

    expect(ghosts(container)).toEqual([]);
  });
});
