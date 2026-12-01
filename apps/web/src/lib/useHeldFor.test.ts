import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useHeldFor } from './useHeldFor';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const render = (active: boolean) =>
  renderHook(({ on }) => useHeldFor(on, 500), { initialProps: { on: active } });

describe('useHeldFor', () => {
  it('turns true only once the flag has stayed on for the whole time', () => {
    const { result } = render(true);
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);
  });

  it('is false at once when the flag ends', () => {
    const { result, rerender } = render(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    rerender({ on: false });

    expect(result.current).toBe(false);
  });

  it('starts counting again from each new start, not from the first', () => {
    const { result, rerender } = render(true);
    act(() => {
      vi.advanceTimersByTime(400);
    });
    rerender({ on: false });
    rerender({ on: true });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(result.current).toBe(false);

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe(true);
  });

  it('never reports a stretch that ended before it began again', () => {
    const { result, rerender } = render(true);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    rerender({ on: false });
    rerender({ on: true });

    expect(result.current).toBe(false);
  });
});
