import { act } from '@testing-library/react';

// jsdom has no Web Animations. These stand in for them: an animation shows its first keyframe
// until it is finished (or its time set to its end), and then its last one if it fills forwards;
// a cancelled one shows nothing. The list layout (listLayout.ts) reads what they show.
export class FakeAnimation {
  playState: AnimationPlayState = 'running';
  readonly finished: Promise<FakeAnimation>;
  private time = 0;
  private settle: { resolve: () => void; reject: (reason: unknown) => void } | null = null;

  constructor(
    readonly element: Element,
    readonly keyframes: Keyframe[],
    readonly options: KeyframeAnimationOptions,
    private readonly all: Set<FakeAnimation>,
  ) {
    this.finished = new Promise<FakeAnimation>((resolve, reject) => {
      this.settle = { resolve: () => resolve(this), reject };
    });
    this.finished.catch(() => undefined);
    all.add(this);
  }

  get id(): string {
    return this.options.id ?? '';
  }

  get duration(): number {
    return Number(this.options.duration ?? 0);
  }

  get currentTime(): number {
    return this.time;
  }

  set currentTime(time: number) {
    this.time = time;
  }

  get atEnd(): boolean {
    return this.playState === 'finished' || this.time >= this.duration;
  }

  // What it shows now: a keyframe's value, or null when it shows nothing.
  shown(property: string): string | number | null {
    if (this.playState === 'finished' && this.options.fill !== 'forwards') return null;

    const frame = this.atEnd ? this.keyframes.at(-1) : this.keyframes[0];
    const value = frame?.[property];

    return typeof value === 'string' || typeof value === 'number' ? value : null;
  }

  finish(): void {
    if (this.playState !== 'running') return;

    this.playState = 'finished';
    this.time = this.duration;
    if (this.options.fill !== 'forwards') this.all.delete(this);
    this.settle?.resolve();
  }

  cancel(): void {
    this.playState = 'idle';
    this.all.delete(this);
    this.settle?.reject(new DOMException('The animation was cancelled.', 'AbortError'));
  }
}

const animations = new Set<FakeAnimation>();

export const animationsOf = (element: Element | null | undefined): FakeAnimation[] =>
  [...animations].filter((animation) => animation.element === element);

// The sum of what an element's animations add to a pixel property (composite: 'add'), or what the
// last one sets it to.
export function animatedPixels(element: Element, property: string): number | null {
  let value: number | null = null;
  for (const animation of animationsOf(element)) {
    const shown = animation.shown(property);
    // A glide's `translate3d(0, Ypx, 0)` reads as its Y.
    const pixels =
      typeof shown === 'string' ? Number.parseFloat(shown.replace(/^.*?,\s*/, '')) : shown;
    if (pixels === null || Number.isNaN(pixels)) continue;

    value = animation.options.composite === 'add' ? (value ?? 0) + pixels : pixels;
  }

  return value;
}

export function mockAnimations() {
  const prototype = Element.prototype as Partial<Element>;
  const original = { animate: prototype.animate, getAnimations: prototype.getAnimations };
  prototype.animate = function (this: Element, frames, options) {
    const keyframes = Array.isArray(frames) ? frames : [];
    const timing = typeof options === 'object' ? options : { duration: options };

    return new FakeAnimation(this, keyframes, timing, animations) as unknown as Animation;
  };

  prototype.getAnimations = function (this: Element, options?: GetAnimationsOptions) {
    const found = [...animations].filter(
      (animation) =>
        animation.element === this ||
        (options?.subtree === true && this.contains(animation.element)),
    );

    return found as unknown as Animation[];
  };

  return {
    // Every animation running ends, and React takes in what follows.
    finishAll: () =>
      act(async () => {
        for (const animation of animations) animation.finish();
        await Promise.resolve();
      }),
    restore: () => {
      prototype.animate = original.animate;
      prototype.getAnimations = original.getAnimations;
      animations.clear();
    },
  };
}
