import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarLayout } from './SidebarLayout';
import { SidebarResizer } from './SidebarResizer';
import {
  dragSidebarWidth,
  setSidebarHidden,
  setSidebarWidth,
  SIDEBAR_STORAGE_KEY,
} from './sidebarSetting';
import { SIDEBAR_WIDTH } from './sidebarWidth';

const stored = () => JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? 'null') as unknown;
const pageWidth = () => document.documentElement.style.getPropertyValue('--sidebar-open-width');

function renderResizer() {
  render(
    <>
      <SidebarLayout />
      <SidebarResizer />
    </>,
  );

  return screen.getByRole('separator', { name: 'Resize sidebar' });
}

// jsdom lays nothing out, so the handle's box is at 0: a pointer's x is the width it asks for.
beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn();
  vi.stubGlobal('innerWidth', 1280);
});

afterEach(() => {
  vi.unstubAllGlobals();
  dragSidebarWidth(null);
  setSidebarWidth(SIDEBAR_WIDTH.initial);
  setSidebarHidden(false);
  localStorage.clear();
});

describe('the sidebar’s resize handle', () => {
  it('is a splitter the keyboard reaches, saying its width and limits', () => {
    const handle = renderResizer();
    expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    expect(handle).toHaveAttribute('tabindex', '0');
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.initial));
    expect(handle).toHaveAttribute('aria-valuemin', String(SIDEBAR_WIDTH.min));
    expect(handle).toHaveAttribute('aria-valuemax', String(SIDEBAR_WIDTH.max));
  });

  it('follows a drag at once, and saves the width where the drag ends', () => {
    const handle = renderResizer();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 300 });
    expect(pageWidth()).toBe('min(300px, 40vw)');
    expect(handle).toHaveAttribute('aria-valuenow', '300');
    expect(stored()).toBeNull();

    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 310 });
    expect(pageWidth()).toBe('min(310px, 40vw)');
    expect(stored()).toEqual({ width: 310, hidden: false });
  });

  it('stops at its limits however far the pointer goes', () => {
    const handle = renderResizer();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 1200 });
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.max));

    fireEvent.pointerUp(handle, { pointerId: 1, clientX: -50 });
    expect(stored()).toEqual({ width: SIDEBAR_WIDTH.min, hidden: false });
  });

  it('leaves a small window two fifths at most', () => {
    vi.stubGlobal('innerWidth', 800);
    const handle = renderResizer();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 600 });
    expect(stored()).toEqual({ width: 320, hidden: false });
  });

  it('ignores moves without a press, and any button but the main one', () => {
    const handle = renderResizer();
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 300 });
    fireEvent.pointerDown(handle, { button: 2, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 300 });
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 300 });
    expect(handle).toHaveAttribute('aria-valuenow', String(SIDEBAR_WIDTH.initial));
    expect(stored()).toBeNull();
  });

  it('goes back to the saved width when the system takes the drag away', () => {
    setSidebarWidth(280);
    const handle = renderResizer();
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 400 });
    fireEvent.pointerCancel(handle, { pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '280');
    expect(pageWidth()).toBe('min(280px, 40vw)');
  });

  it('resizes with the arrow keys, Home and End', async () => {
    const user = userEvent.setup();
    const handle = renderResizer();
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

  it('goes back to the usual width on a double click', async () => {
    const user = userEvent.setup();
    setSidebarWidth(380);
    const handle = renderResizer();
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
