import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getListView, resetListView, setListQuery } from '../../src/features/project/listViewStore';
import type { ProjectSearchState } from '../../src/features/project/search/useProjectSearch';
import { useSearchLayout } from '../../src/features/project/search/useSearchLayout';

const searchState = (open: boolean): ProjectSearchState => ({
  open,
  query: '',
  setQuery: vi.fn(),
  start: vi.fn(),
  cancel: vi.fn(),
});

afterEach(() => resetListView('MOB'));

// Third review of PT-300: a phone shows no field for the list's search any more, so a search typed
// on desktop went on filtering the list unseen once the window narrowed to a phone's, with no way
// to clear it short of reopening the project.
describe('regression: a desktop search does not filter the phone list unseen', () => {
  it('clears the list search when the layout becomes a phone', () => {
    setListQuery('MOB', 'foo');
    const search = searchState(false);
    const { rerender } = renderHook(({ phone }) => useSearchLayout('MOB', phone, search), {
      initialProps: { phone: false },
    });
    expect(getListView('MOB').query).toBe('foo');
    rerender({ phone: true });
    expect(getListView('MOB').query).toBe('');
  });

  it('closes an open search layer when the layout becomes a desktop', () => {
    const search = searchState(true);
    const { rerender } = renderHook(({ phone }) => useSearchLayout('MOB', phone, search), {
      initialProps: { phone: true },
    });
    expect(search.cancel).not.toHaveBeenCalled();
    rerender({ phone: false });
    expect(search.cancel).toHaveBeenCalledOnce();
  });
});
