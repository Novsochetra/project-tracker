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
  capsuleRef: RefObject<HTMLButtonElement | null>;
}

export function useProjectSearch(): ProjectSearch {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const capsuleRef = useRef<HTMLButtonElement>(null);

  // iOS shows the keyboard only for a focus inside the tap itself, so the field is put on screen
  // and focused before the tap's handler returns. The last search is cleared here, not on Cancel,
  // so the layer keeps its rows while it fades out.
  const start = useCallback(() => {
    flushSync(() => {
      setQuery('');
      setOpen(true);
    });
    inputRef.current?.focus();
  }, []);

  // The keyboard goes with the layer rather than after it, and the bar comes back once the field
  // has let go of focus. Focus returns to the capsule after the bar's render, which takes it out
  // of inert.
  const cancel = useCallback(() => {
    inputRef.current?.blur();
    setOpen(false);
    requestAnimationFrame(() => capsuleRef.current?.focus({ preventScroll: true }));
  }, []);

  const search = useMemo(
    () => ({ open, query, setQuery, start, cancel }),
    [open, query, start, cancel],
  );

  return { search, inputRef, capsuleRef };
}
