import { describe, expect, it } from 'vitest';
import { APPEARANCES, color, contrast } from './contrast';

// WCAG 1.4.11: a control's state needs 3:1 against what is next to it.
const AA_CONTROL = 3;

// An on switch takes the app's ink, as the New ticket does (docs/architecture.md §1.17): its
// track against the cards it sits on, and its knob against the track.
const PAIRS = APPEARANCES.flatMap((appearance) => [
  { appearance, mark: '--switch-on', background: '--surface' },
  { appearance, mark: '--switch-on', background: '--grouped-surface' },
  { appearance, mark: '--switch-on-knob', background: '--switch-on' },
]);

describe('regression: an on switch reads against its card, and its knob against it', () => {
  it.each(PAIRS)('$appearance: $mark on $background', ({ appearance, mark, background }) => {
    const ratio = contrast(color(mark, appearance), color(background, appearance));

    expect(ratio, `${mark} on ${background} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(
      AA_CONTROL,
    );
  });
});
