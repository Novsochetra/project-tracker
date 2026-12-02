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

function otherTabSaves(setting: { width: number; hidden: boolean }): void {
  localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(setting));
  window.dispatchEvent(new StorageEvent('storage', { key: SIDEBAR_STORAGE_KEY }));
}

afterEach(() => {
  vi.restoreAllMocks();
  dragSidebarWidth(null);
  setSidebarWidth(SIDEBAR_WIDTH.initial);
  setSidebarHidden(false);
  localStorage.clear();
});

describe('sidebar setting', () => {
  it('starts open at the usual width', () => {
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

  it('follows another tab’s change, in every part at once', () => {
    const width = renderHook(() => useSidebarWidth());
    const hidden = renderHook(() => useSidebarHidden());

    act(() => otherTabSaves({ width: 344, hidden: true }));
    expect(width.result.current).toBe(344);
    expect(hidden.result.current).toBe(true);
    expect(sidebarWidth()).toBe(344);
  });

  it('keeps another tab’s hidden sidebar hidden when this tab resizes', () => {
    renderHook(() => useSidebarHidden());
    act(() => otherTabSaves({ width: 240, hidden: true }));

    setSidebarWidth(300);
    expect(stored()).toEqual({ width: 300, hidden: true });
  });

  it('ignores what another tab stores under other keys', () => {
    const width = renderHook(() => useSidebarWidth());
    act(() => setSidebarWidth(300));
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'tracker.appearance' }));
    });
    expect(width.result.current).toBe(300);
  });

  it('reads as open at the usual width once storage was cleared or can’t be read', () => {
    const width = renderHook(() => useSidebarWidth());
    act(() => setSidebarWidth(300));

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });
    expect(width.result.current).toBe(SIDEBAR_WIDTH.initial);
    expect(sidebarHidden()).toBe(false);
  });

  it('stops listening to other tabs once nothing shows the sidebar', () => {
    const removed = vi.spyOn(window, 'removeEventListener');
    renderHook(() => useSidebarWidth()).unmount();
    expect(removed).toHaveBeenCalledWith('storage', expect.any(Function));
  });

  // PT-304's second review: while nothing showed the sidebar nothing listened, and the first part
  // back showed the setting from before, which its next save wrote over the other tab's.
  it('reads what another tab saved while nothing here showed the sidebar', () => {
    renderHook(() => useSidebarWidth()).unmount();
    localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ width: 300, hidden: true }));

    const hidden = renderHook(() => useSidebarHidden());
    expect(hidden.result.current).toBe(true);

    setSidebarWidth(260);
    expect(stored()).toEqual({ width: 260, hidden: true });
  });

  it('keeps a choice storage refused through a time nothing showed the sidebar', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    setSidebarWidth(330);

    const width = renderHook(() => useSidebarWidth());
    expect(width.result.current).toBe(330);
  });

  it('ends a drag when the sidebar is hidden under it', () => {
    setSidebarWidth(300);
    dragSidebarWidth(380);
    setSidebarHidden(true);
    expect(sidebarWidth()).toBe(300);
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
