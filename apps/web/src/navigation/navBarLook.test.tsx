import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SIDEWAYS_QUERY } from '../lib/media';
import { mockPhone } from '../overlays/testing';
import { tokenValue } from '../../test/regression/contrast';
import { phoneRule, phoneStyle, pixels } from '../../test/regression/phoneCss';
import { NavBar } from './NavBar';
import { NavBarButton } from './NavBarButton';

const BAR = 'navigation/NavBar.module.css';
const BUTTON = 'navigation/NavBarButton.module.css';

let restore: () => void;

beforeEach(() => {
  restore = mockPhone(true);
});

afterEach(() => restore());

function renderBar() {
  render(
    <NavBar
      title="Mobile app"
      backLabel="Projects"
      onBack={() => undefined}
      right={<NavBarButton aria-label="Project options">•••</NavBarButton>}
    />,
  );
  const back = screen.getByRole('button', { name: 'Back to Projects' });

  return {
    bar: back.closest('header')!,
    back,
    options: screen.getByRole('button', { name: 'Project options' }),
  };
}

// PT-303: the phone's nav bar is no slab; round raised buttons float over the screen, as on the
// owner's arcade.
describe('the phone nav bar’s look', () => {
  it('has no slab or line: a see-through tint of the page thins out to nothing at its lower edge', () => {
    const style = phoneStyle(renderBar().bar, BAR);
    expect(style.has('border-bottom')).toBe(false);
    expect(style.has('backdrop-filter')).toBe(false);

    expect(pixels(style.get('--fade'))).toBeGreaterThan(0);
    const background = (style.get('background') ?? '')
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(')
      .replace(/ \)/g, ')');
    const page = tokenValue('--page');
    expect(background.startsWith('linear-gradient(to bottom,')).toBe(true);
    expect(background.endsWith(', transparent)')).toBe(true);
    // PT-305: an opaque page color cut what scrolled under it off at a hard line.
    expect(background).not.toContain(`${page} calc(`);
    expect(background).toMatch(new RegExp(`color-mix\\(in srgb, ${page} \\d+%, transparent\\)`));
  });

  // PT-305: the owner's arcade frosts what scrolls under its bar; ours faded it to the page color.
  it('frosts what scrolls under it, more toward the status bar', () => {
    const soft = phoneRule(BAR, '.bar::before');
    const strong = phoneRule(BAR, '.bar::after');
    const blur = (filter: string | undefined) =>
      pixels(/blur\(([\d.]+)px\)/.exec(filter ?? '')?.[1]);

    for (const layer of [soft, strong]) {
      expect(layer.get('backdrop-filter')).toBe(layer.get('-webkit-backdrop-filter'));
      expect(layer.get('mask-image')).toBe(layer.get('-webkit-mask-image'));
      expect(layer.get('mask-image')).toMatch(/^linear-gradient\(to bottom, .+, transparent\)$/);
    }

    expect(blur(soft.get('backdrop-filter'))).toBeGreaterThan(0);
    expect(blur(strong.get('backdrop-filter'))).toBeGreaterThan(blur(soft.get('backdrop-filter')));
    expect(strong.get('mask-image')).toContain('env(safe-area-inset-top');
  });

  it('is exactly as tall as the place sticky headers stop under it', () => {
    const stickyTop = phoneRule('design/tokens.css', ':root').get('--sticky-top');
    expect(stickyTop).toContain('52px');
    expect(phoneStyle(renderBar().bar, BAR).get('min-height')).toBe(stickyTop);
  });

  it('draws back as a round raised button holding only its chevron', () => {
    const { back } = renderBar();
    expect(back.querySelector('svg')).not.toBeNull();
    expect(back).toHaveTextContent('');

    const style = phoneStyle(back, BUTTON);
    expect(style.get('width')).toBe('44px');
    expect(style.get('height')).toBe('44px');
    expect(pixels(style.get('border-radius'))).toBeGreaterThanOrEqual(22);
    expect(style.get('background')).toBe(tokenValue('--surface'));
    expect(style.get('box-shadow')).toBe(tokenValue('--shadow-floating'));
  });

  it('draws back and the bar’s other buttons as the same part', () => {
    const { back, options } = renderBar();
    expect(back).toHaveClass('button');
    expect(options).toHaveClass('button');
    expect(back.tagName).toBe(options.tagName);
  });

  it('takes a tap on the corners its circle cuts off', () => {
    const target = phoneRule(BUTTON, '.button::before');
    expect(target.get('position')).toBe('absolute');
    expect(target.get('inset')).toBe('calc((100% - 44px) / 2)');
    expect(phoneRule(BUTTON, '.button').get('position')).toBe('relative');
  });

  it('shrinks and dims when pressed, as the floating New ticket does', () => {
    const pressed = phoneRule(BUTTON, '.button:active');
    const floating = phoneRule(
      'components/FloatingButton/FloatingButton.module.css',
      '.button:active',
    );
    expect(pressed.get('transform')).toBe(floating.get('transform'));
    expect(pressed.get('filter')).toBe(floating.get('filter'));
  });

  it('keeps the buttons clear of the screen’s edges and of each other', () => {
    const { bar, options } = renderBar();
    const sides = (phoneStyle(bar, BAR).get('padding') ?? '').match(
      /calc\(16px \+ env\(safe-area-inset-(right|left)/g,
    );
    expect(sides).toHaveLength(2);
    expect(pixels(phoneStyle(options.parentElement!, BAR).get('gap'))).toBeGreaterThanOrEqual(8);
  });

  // Sideways the bar is 44px tall: a circle that tall touched the screen's top edge (PT-303's
  // review).
  it('draws the buttons smaller in the sideways bar', () => {
    const css = readFileSync(join(import.meta.dirname, 'NavBarButton.module.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s+/g, ' ');
    const sideways = css.slice(css.indexOf(`@media ${SIDEWAYS_QUERY}`));
    expect(css).toContain(`@media ${SIDEWAYS_QUERY}`);
    expect(sideways).toContain(
      '.button { width: calc(var(--touch-target) - var(--space-2)); height: calc(var(--touch-target) - var(--space-2)); }',
    );
  });
});
