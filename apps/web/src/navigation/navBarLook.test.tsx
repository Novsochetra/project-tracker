import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mockPhone } from '../overlays/testing';
import { APPEARANCES, tokenValue } from '../../test/regression/contrast';
import { phoneStyle, pixels } from '../../test/regression/phoneCss';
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
  it('has no slab, line or glass: the page color fades out at its lower edge', () => {
    const style = phoneStyle(renderBar().bar, BAR);
    expect(style.has('border-bottom')).toBe(false);
    expect(style.has('backdrop-filter')).toBe(false);

    const background = style.get('background') ?? '';
    expect(background).toMatch(/^linear-gradient\(\s*to bottom,/);
    expect(background).toContain(tokenValue('--page'));
    expect(background).toMatch(/transparent\)\s*\)$/);
    expect(pixels(style.get('--fade'))).toBeGreaterThan(0);
  });

  it('fades to the page’s own color in each appearance', () => {
    expect(APPEARANCES.map((appearance) => tokenValue('--page', appearance))).toEqual([
      '#ffffff',
      '#000000',
    ]);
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

  it('draws the bar’s other buttons the same way', () => {
    const { back, options } = renderBar();
    const backStyle = phoneStyle(back, BUTTON);
    const optionsStyle = phoneStyle(options, BUTTON);
    for (const property of ['width', 'height', 'border-radius', 'background', 'box-shadow']) {
      expect(optionsStyle.get(property), property).toBe(backStyle.get(property));
    }
  });

  it('keeps the buttons clear of the screen’s edges and of each other', () => {
    const { bar, options } = renderBar();
    const sides = (phoneStyle(bar, BAR).get('padding') ?? '').match(
      /calc\(16px \+ env\(safe-area-inset-(right|left)/g,
    );
    expect(sides).toHaveLength(2);
    expect(pixels(phoneStyle(options.parentElement!, BAR).get('gap'))).toBeGreaterThanOrEqual(8);
  });

  it('raises a dark button with a hairline, since black swallows its shadow', () => {
    expect(tokenValue('--shadow-floating', 'dark')).toContain('0 0 0 0.5px');
  });
});
