import { useEffect, useState } from 'react';

// True once `active` has stayed true for `ms`, and false again the moment it ends.
export function useHeldFor(active: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  const [was, setWas] = useState(active);
  // Reset during render, so the first render after a change never reports the old stretch.
  if (was !== active) {
    setWas(active);
    setHeld(false);
  }

  useEffect(() => {
    if (!active) return;

    const timer = setTimeout(() => setHeld(true), ms);

    return () => clearTimeout(timer);
  }, [active, ms]);

  return active && held;
}
