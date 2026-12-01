import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FlipFrame, FlipGhosts } from './FlipFrame';

const ROW = 44;
const CARD_TOP = 50;

interface Played {
  id: string;
  target: Element;
  keyframes: Keyframe[];
  onfinish: (() => void) | null;
  oncancel: (() => void) | null;
}

let played: Played[] = [];
const saved = {
  animate: Element.prototype.animate,
  getAnimations: Element.prototype.getAnimations,
  rect: Element.prototype.getBoundingClientRect,
};

const rect = (top: number, height: number) =>
  ({ top, bottom: top + height, left: 0, right: 375, width: 375, height }) as DOMRect;

// jsdom lays nothing out: rows stack 44px apart in a card at 50, as the page would draw them.
function layout(this: Element): DOMRect {
  if (this.classList.contains('frame')) return rect(0, 600);
  if (this.hasAttribute('data-flip-box'))
    return rect(CARD_TOP, this.querySelectorAll('li').length * ROW);
  if (this.matches('[data-flip-box] > [data-flip-ghosts]')) return rect(CARD_TOP, 0);
  if (this.matches('li'))
    return rect(CARD_TOP + [...this.parentElement!.children].indexOf(this) * ROW, ROW);
  if (this instanceof HTMLElement && this.hasAttribute('data-flip-ghost')) {
    return rect(CARD_TOP + Number.parseFloat(this.style.top), ROW);
  }

  return rect(0, 0);
}

beforeEach(() => {
  played = [];
  Element.prototype.getBoundingClientRect = layout;
  Element.prototype.getAnimations = () => [];
  Element.prototype.animate = function (this: Element, keyframes, options) {
    const animation: Played = {
      id: typeof options === 'object' ? (options.id ?? '') : '',
      target: this,
      keyframes: keyframes as Keyframe[],
      onfinish: null,
      oncancel: null,
    };
    played.push(animation);

    return animation as unknown as Animation;
  };
});

afterEach(() => {
  Element.prototype.animate = saved.animate;
  Element.prototype.getAnimations = saved.getAnimations;
  Element.prototype.getBoundingClientRect = saved.rect;
});

function List({ keys, hold = false }: { keys: string[]; hold?: boolean }) {
  return (
    <FlipFrame className="frame" watch={[keys.join()]} hold={hold}>
      <div data-flip="card" data-flip-box="">
        <FlipGhosts />
        <ul>
          {keys.map((key) => (
            <li key={key} data-flip={key}>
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
    expect(ghost!.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(ghost!.querySelector('[data-flip]')).toBeNull();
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

  it('changes at once where there are no Web Animations', () => {
    Reflect.deleteProperty(Element.prototype, 'animate');
    const { container, rerender } = render(<List keys={['a', 'b']} />);
    rerender(<List keys={['b']} />);

    expect(ghosts(container)).toEqual([]);
  });
});
