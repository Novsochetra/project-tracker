import { useEffect, useRef, type RefObject } from 'react';
import { revealWhileSettling, type Reveal } from './revealWhileSettling';

// What replaced the control that made it takes focus, which also reads it out, and comes into view
// (on a phone it opens below the fold; focus would jump to it, so it glides in unless motion is
// reduced). `settling` is whether what lies around it is still fetching, such as the list a create
// refetches: it is followed until that ends.
export function useRevealOnShow(ref: RefObject<HTMLElement | null>, settling: boolean): void {
  const revealRef = useRef<Reveal | null>(null);
  const settlingAtShow = useRef(settling);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    element.focus({ preventScroll: true });
    const reveal = revealWhileSettling(element, settlingAtShow.current);
    revealRef.current = reveal;

    return reveal.stop;
  }, [ref]);

  useEffect(() => {
    if (!settling) revealRef.current?.settle();
  }, [settling]);
}
