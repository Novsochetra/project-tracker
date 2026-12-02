import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarLayout } from './SidebarLayout';
import { SidebarResizer } from './SidebarResizer';
import {
  setSidebarHidden,
  setSidebarWidth,
  SIDEBAR_STORAGE_KEY,
  sidebarWidth,
} from './sidebarSetting';
import { SIDEBAR_ID, SIDEBAR_WIDTH } from './sidebarWidth';

const stored = () => JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? 'null') as unknown;
const pageWidth = () => document.documentElement.style.getPropertyValue('--sidebar-open-width');
const capture = vi.fn();

function renderResizer() {
  const view = render(
    <>
      <SidebarLayout />
      <SidebarResizer />
    </>,
  );

  return { ...view, handle: screen.getByRole('separator', { name: 'Resize sidebar' }) };
}

// The width CSS's vw goes by, which jsdom leaves at 0.
const setWindowWidth = (width: number) =>
  vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(width);

function resizeWindow(width: number): void {
  setWindowWidth(width);
  fireEvent(window, new Event('resize'));
}

const press = (handle: Element, init: PointerEventInit = {}) =>
  fireEvent.pointerDown(handle, { button: 0, buttons: 1, pointerId: 1, clientX: 0, ...init });
const move = (handle: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerMove(handle, { buttons: 1, pointerId: 1, clientX, ...init });
const release = (handle: Element, clientX: number) =>
  fireEvent.pointerUp(handle, { pointerId: 1, clientX });

// jsdom lays nothing out, so the handle's box is at 0: a pointer's x is the width it asks for.
// It has no pointer capture either.
beforeEach(() => {
  Element.prototype.setPointerCapture = capture;
  setWindowWidth(1280);
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture');
  capture.mockClear();
  vi.restoreAllMocks();
  setSidebarWidth(SIDEBAR_WIDTH.initial);
  setSidebarHidden(false);
  localStorage.clear();
});

describe('the sidebar’s resize handle', () => {
  it('is a splitter the keyboard reaches, saying what it sizes, its width and its limits', () => {
    const { handle } = renderResizer();
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('aria-controls', SIDEBAR_ID);
    expect(handle).toHaveAttribute('tabindex', '0');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.initial));
    expect(handle).toHaveAttribute('aria-valuetext', `${SIDEBAR_WIDTH.initial} pixels`);
    expect(handle).toHaveAttribute('aria-valuemin', String(SIDEBAR_WIDTH.min));
    expect(handle).toHaveAttribute('aria-valuemax', String(SIDEBAR_WIDTH.max));
  });

  it('follows a drag at once, and saves the width where the drag ends', () => {
    const { handle } = renderResizer();
    press(handle);
    expect(capture).toHaveBeenCalledWith(1);

    move(handle, 300);
    expect(pageWidth()).toBe('min(300px, 40vw)');
    expect(handle).toHaveAttribute('aria-valuenow', '300');
    expect(handle).toHaveAttribute('data-dragging');
    expect(stored()).toBeNull();

    release(handle, 310);
    expect(pageWidth()).toBe('min(310px, 40vw)');
    expect(handle).not.toHaveAttribute('data-dragging');
    expect(stored()).toEqual({ width: 310, hidden: false });
  });

  it('stops at its limits however far the pointer goes', () => {
    const { handle } = renderResizer();
    press(handle);
    move(handle, 1200);
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.max));

    release(handle, -50);
    expect(stored()).toEqual({ width: SIDEBAR_WIDTH.min, hidden: false });
  });

  it('ignores moves without a press, the other buttons, and the Mac’s control-click', () => {
    const { handle } = renderResizer();
    move(handle, 300);

    press(handle, { button: 2, buttons: 2 });
    move(handle, 300, { buttons: 2 });
    release(handle, 300);

    press(handle, { ctrlKey: true });
    move(handle, 300);
    release(handle, 300);

    expect(capture).not.toHaveBeenCalled();
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.initial));
    expect(stored()).toBeNull();
  });

  it('ignores another finger while one drags', () => {
    const { handle } = renderResizer();
    press(handle);
    move(handle, 300);
    move(handle, 400, { pointerId: 2 });
    fireEvent.pointerUp(handle, { pointerId: 2, clientX: 400 });
    expect(handle).toHaveAttribute('aria-valuenow', '300');
    expect(stored()).toBeNull();
  });

  it('saves nothing for a press that never moves, such as each half of a double click', () => {
    setSidebarWidth(300);
    const save = vi.spyOn(Storage.prototype, 'setItem');
    const { handle } = renderResizer();
    press(handle);
    release(handle, 0);
    expect(save).not.toHaveBeenCalled();
    expect(sidebarWidth()).toBe(300);
  });

  // PT-304's second review: a second finger's press took the drag over, and its release, which
  // never moved, ended it with the first finger's width shown and unsaved.
  it('keeps following the first finger when a second one presses and lifts', () => {
    const { handle } = renderResizer();
    press(handle);
    move(handle, 300);
    press(handle, { pointerId: 2, clientX: 300 });
    fireEvent.pointerUp(handle, { pointerId: 2, clientX: 300 });
    fireEvent.pointerCancel(handle, { pointerId: 2 });
    fireEvent.lostPointerCapture(handle, { pointerId: 2 });

    move(handle, 320);
    expect(handle).toHaveAttribute('aria-valuenow', '320');

    release(handle, 330);
    expect(handle).not.toHaveAttribute('data-dragging');
    expect(stored()).toEqual({ width: 330, hidden: false });
  });

  it.each([
    [
      'the system takes the pointer away',
      (handle: Element) => fireEvent.pointerCancel(handle, { pointerId: 1 }),
    ],
    [
      'the handle loses the pointer',
      (handle: Element) => fireEvent.lostPointerCapture(handle, { pointerId: 1 }),
    ],
    [
      'a move arrives with the button already up',
      (handle: Element) => move(handle, 420, { buttons: 0 }),
    ],
  ])('goes back to the saved width when %s, and stops following', (_name, interrupt) => {
    setSidebarWidth(280);
    const { handle } = renderResizer();
    press(handle);
    move(handle, 400);
    interrupt(handle);
    expect(handle).toHaveAttribute('aria-valuenow', '280');
    expect(pageWidth()).toBe('min(280px, 40vw)');

    move(handle, 350);
    release(handle, 350);
    expect(handle).toHaveAttribute('aria-valuenow', '280');
    expect(stored()).toEqual({ width: 280, hidden: false });
  });

  it('leaves the pointer’s loss after a normal release alone', () => {
    const { handle } = renderResizer();
    press(handle);
    move(handle, 300);
    release(handle, 300);
    fireEvent.lostPointerCapture(handle, { pointerId: 1 });
    expect(stored()).toEqual({ width: 300, hidden: false });
  });

  it('drops a drag when the handle goes mid-drag, as when the window turns phone-sized', () => {
    setSidebarWidth(280);
    const { handle, unmount } = renderResizer();
    press(handle);
    move(handle, 400);
    expect(sidebarWidth()).toBe(400);

    unmount();
    expect(sidebarWidth()).toBe(280);
  });

  it('resizes with the arrow keys, Home and End', async () => {
    const user = userEvent.setup();
    const { handle } = renderResizer();
    handle.focus();

    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(stored()).toEqual({
      width: SIDEBAR_WIDTH.initial + 2 * SIDEBAR_WIDTH.step,
      hidden: false,
    });

    await user.keyboard('{ArrowLeft}');
    expect(handle).toHaveAttribute(
      'aria-valuenow',
      String(SIDEBAR_WIDTH.initial + SIDEBAR_WIDTH.step),
    );

    await user.keyboard('{Home}');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.min));

    await user.keyboard('{End}');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.max));
  });

  it('leaves the browser its Back and Forward keys', () => {
    const { handle } = renderResizer();
    for (const modifier of ['altKey', 'metaKey', 'ctrlKey']) {
      const handled = !fireEvent.keyDown(handle, { key: 'ArrowLeft', [modifier]: true });
      expect(handled, modifier).toBe(false);
    }

    expect(stored()).toBeNull();
  });

  it('goes back to the usual width on a double click', async () => {
    const user = userEvent.setup();
    setSidebarWidth(380);
    const { handle } = renderResizer();
    await user.dblClick(handle);
    expect(stored()).toEqual({ width: SIDEBAR_WIDTH.initial, hidden: false });
  });

  it('takes its width off the page when the sidebar goes, as on a phone', () => {
    setSidebarWidth(300);
    const { unmount } = render(<SidebarLayout />);
    expect(pageWidth()).toBe('min(300px, 40vw)');

    unmount();
    expect(pageWidth()).toBe('');
  });
});

// PT-304's review: at 900px a sidebar saved at 420px shows 360px wide, but the handle said 420
// of 420, the first arrow left changed nothing, and a click or an arrow right saved 360.
describe('the handle in a window too small for the saved width', () => {
  beforeEach(() => {
    setSidebarWidth(420);
    setWindowWidth(900);
  });

  it('says the width on screen and the most this window allows', () => {
    const { handle } = renderResizer();
    expect(handle).toHaveAttribute('aria-valuenow', '360');
    expect(handle).toHaveAttribute('aria-valuetext', '360 pixels');
    expect(handle).toHaveAttribute('aria-valuemax', '360');
  });

  it('follows the window as it is resized', () => {
    const { handle } = renderResizer();
    resizeWindow(800);
    expect(handle).toHaveAttribute('aria-valuenow', '320');

    resizeWindow(1280);
    expect(handle).toHaveAttribute('aria-valuenow', '420');
  });

  it('keeps the saved width through a click and through keys that change nothing here', async () => {
    const user = userEvent.setup();
    const { handle } = renderResizer();
    press(handle);
    release(handle, 0);
    handle.focus();
    await user.keyboard('{ArrowRight}{End}');
    expect(stored()).toEqual({ width: 420, hidden: false });
  });

  it('steps from the width on screen', async () => {
    const user = userEvent.setup();
    const { handle } = renderResizer();
    handle.focus();
    await user.keyboard('{ArrowLeft}');
    expect(handle).toHaveAttribute('aria-valuenow', String(360 - SIDEBAR_WIDTH.step));
    expect(stored()).toEqual({ width: 360 - SIDEBAR_WIDTH.step, hidden: false });
  });

  it('lets a drag reach two fifths of the window and no further', () => {
    const { handle } = renderResizer();
    press(handle);
    move(handle, 300);
    release(handle, 700);
    expect(stored()).toEqual({ width: 360, hidden: false });
  });
});
