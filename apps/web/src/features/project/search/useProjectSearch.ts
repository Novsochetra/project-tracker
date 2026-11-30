import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';

export interface ProjectSearchState {
  open: boolean;
  query: string;
  setQuery: (query: string) => void;
  start: () => void;
  cancel: () => void;
}

export interface ProjectSearch {
  search: ProjectSearchState;
  inputRef: RefObject<HTMLInputElement | null>;
}

export function useProjectSearch(): ProjectSearch {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  // iOS shows the keyboard only for a focus inside the tap itself, so the field is put on screen
  // and focused before the tap's handler returns.
  const start = useCallback(() => {
    flushSync(() => setOpen(true));
    inputRef.current?.focus();
  }, []);

  const cancel = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  const search = useMemo(
    () => ({ open, query, setQuery, start, cancel }),
    [open, query, start, cancel],
  );

  return { search, inputRef };
}
