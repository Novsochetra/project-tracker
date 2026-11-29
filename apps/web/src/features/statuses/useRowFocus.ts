import { useRef } from 'react';
import { prefersReducedMotionNow } from '../../lib/media';

const FOCUS = { preventScroll: true } as const;

// A new label lands at the top of the list, far from the editor that made it in a long list.
function showRow(row: HTMLButtonElement): void {
  row.focus(FOCUS);
  row.scrollIntoView?.({
    block: 'nearest',
    behavior: prefersReducedMotionNow() ? 'instant' : 'smooth',
  });
}

// A status just created has no row until the list refreshes, so focus waits for its row to mount.
export function useRowFocus() {
  const rows = useRef(new Map<string, HTMLButtonElement>());
  const waitingFor = useRef<string | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const rowRef = (id: string) => (element: HTMLButtonElement | null) => {
    if (!element) {
      rows.current.delete(id);
      return;
    }

    rows.current.set(id, element);
    if (waitingFor.current !== id) return;

    waitingFor.current = null;
    showRow(element);
  };

  const focusRow = (id?: string) => {
    const row = id ? rows.current.get(id) : undefined;
    waitingFor.current = row ? null : (id ?? null);
    if (row) {
      showRow(row);
      return;
    }

    addRef.current?.focus(FOCUS);
  };

  return { addRef, rowRef, focusRow };
}
