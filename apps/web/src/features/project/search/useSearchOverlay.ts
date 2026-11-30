import { useEffect, useRef, type RefObject } from 'react';
import { trapTab } from '../../../overlays/focus';
import { isTopOverlay, pushOverlay } from '../../../overlays/overlayStack';
import { lockBodyScroll } from '../../../overlays/scrollLock';

// The sheets' overlay rules without their focus handling: the field is focused inside the tap,
// and focus goes back to the capsule only on Cancel, not when a ticket is opened over the layer.
// Inactive while another screen is on top, so that screen's scroll and status bar tap still work.
export function useSearchOverlay(
  active: boolean,
  onClose: () => void,
  layerRef: RefObject<HTMLElement | null>,
): void {
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const layer = layerRef.current;
    if (!active || !layer) return;

    const token = Symbol('search');
    const pop = pushOverlay(token);
    const unlock = lockBodyScroll();
    // On window, so Escape works after the Search key has put the keyboard away.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTopOverlay(token)) return;

      if (event.key === 'Tab') trapTab(event, layer);
      if (event.key !== 'Escape') return;

      event.preventDefault();
      onCloseRef.current();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unlock();
      pop();
    };
  }, [active, layerRef]);
}
