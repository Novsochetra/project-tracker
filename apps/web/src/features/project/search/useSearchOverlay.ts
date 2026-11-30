import { useEffect, useRef, type RefObject } from 'react';
import { trapTab } from '../../../overlays/focus';
import { isTopOverlay, pushOverlay } from '../../../overlays/overlayStack';
import { lockBodyScroll } from '../../../overlays/scrollLock';

// Focus left on the page, as a blur leaves it, starts again from the layer.
function trapInside(event: KeyboardEvent, layer: HTMLElement): void {
  if (!layer.contains(document.activeElement)) layer.focus({ preventScroll: true });
  trapTab(event, layer);
}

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

    // Back from a ticket opened from it, the screen's own focus lands behind the layer, since a
    // tapped row never took focus on iOS; a screen reader must start in the layer.
    const frame = requestAnimationFrame(() => {
      if (!layer.contains(document.activeElement)) layer.focus({ preventScroll: true });
    });

    const token = Symbol('search');
    const pop = pushOverlay(token);
    const unlock = lockBodyScroll();
    // On window, so Escape works after the Search key has put the keyboard away.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !isTopOverlay(token)) return;

      if (event.key === 'Tab') trapInside(event, layer);
      if (event.key !== 'Escape') return;

      event.preventDefault();
      onCloseRef.current();
    };

    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      unlock();
      pop();
    };
  }, [active, layerRef]);
}
