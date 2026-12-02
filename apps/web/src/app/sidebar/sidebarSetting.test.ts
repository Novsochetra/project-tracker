import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dragSidebarWidth,
  setSidebarHidden,
  setSidebarWidth,
  SIDEBAR_STORAGE_KEY,
  sidebarHidden,
  sidebarWidth,
  useSidebarHidden,
  useSidebarWidth,
} from './sidebarSetting';
import { SIDEBAR_WIDTH } from './sidebarWidth';

const stored = () => JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? 'null') as unknown;

afterEach(() => {
  vi.restoreAllMocks();
  dragSidebarWidth(null);
  setSidebarWidth(SIDEBAR_WIDTH.initial);
  setSidebarHidden(false);
  localStorage.clear();
});

describe('sidebar setting', () => {
  it('starts open at the usual width', () => {
    localStorage.clear();
    expect(sidebarWidth()).toBe(SIDEBAR_WIDTH.initial);
    expect(sidebarHidden()).toBe(false);
  });

  it('keeps the width and whether it shows for the next visit, each without the other', () => {
    setSidebarWidth(312);
    setSidebarHidden(true);
    expect(stored()).toEqual({ width: 312, hidden: true });

    setSidebarWidth(280);
    expect(stored()).toEqual({ width: 280, hidden: true });
  });

  it('never saves a width outside the limits', () => {
    setSidebarWidth(9000);
    expect(sidebarWidth()).toBe(SIDEBAR_WIDTH.max);
  });

  it('shows a dragged width at once and saves it only when the drag ends', () => {
    dragSidebarWidth(350);
    expect(sidebarWidth()).toBe(350);
    expect(stored()).toBeNull();

    setSidebarWidth(360);
    expect(sidebarWidth()).toBe(360);
    expect(stored()).toEqual({ width: 360, hidden: false });
  });

  it('goes back to the saved width when a drag is cancelled', () => {
    setSidebarWidth(300);
    dragSidebarWidth(380);
    dragSidebarWidth(null);
    expect(sidebarWidth()).toBe(300);
  });

  it('still holds the choice for this visit when storage refuses it', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    setSidebarWidth(330);
    setSidebarHidden(true);
    expect(sidebarWidth()).toBe(330);
    expect(sidebarHidden()).toBe(true);
  });

  it('reads as open at the usual width when storage can’t be read', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    expect(sidebarWidth()).toBe(SIDEBAR_WIDTH.initial);
    expect(sidebarHidden()).toBe(false);
  });

  it('tells the parts that show it', () => {
    const width = renderHook(() => useSidebarWidth());
    const hidden = renderHook(() => useSidebarHidden());

    act(() => dragSidebarWidth(288));
    expect(width.result.current).toBe(288);

    act(() => setSidebarHidden(true));
    expect(hidden.result.current).toBe(true);
  });
});
