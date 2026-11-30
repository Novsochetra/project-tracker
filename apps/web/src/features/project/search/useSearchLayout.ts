import { useEffect } from 'react';
import { getListView, setListQuery } from '../listViewStore';
import type { ProjectSearchState } from './useProjectSearch';

// A phone has no field for the list's search, so a desktop search would go on filtering the list
// unseen once the window narrows; a desktop has no search layer, so an open one closes when the
// window widens.
export function useSearchLayout(projectKey: string, isPhone: boolean, search: ProjectSearchState) {
  const { open, cancel } = search;

  useEffect(() => {
    if (isPhone && getListView(projectKey).query !== '') setListQuery(projectKey, '');
    if (!isPhone && open) cancel();
  }, [projectKey, isPhone, open, cancel]);
}
