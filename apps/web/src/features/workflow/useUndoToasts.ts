import { useCallback, useEffect, useRef } from 'react';
import { useToast } from '../../components';

// An Undo toast undoes a change to the draft, so it goes with the draft: when the workflow is
// saved, cancelled or closed, an Undo left on screen would change nothing a person can see. A
// toast replaces the one before it, so only the latest can still be up.
export function useUndoToasts() {
  const toast = useToast();
  const latest = useRef<number | null>(null);

  const dismissAll = useCallback(() => {
    if (latest.current !== null) toast.dismiss(latest.current);
    latest.current = null;
  }, [toast]);

  useEffect(() => dismissAll, [dismissAll]);

  const offer = useCallback(
    (text: string, undo: () => void) => {
      latest.current = toast.show(text, { undo });
    },
    [toast],
  );

  return { offer, dismissAll };
}
