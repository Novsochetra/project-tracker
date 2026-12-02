import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { dragSidebarWidth, setSidebarWidth, sidebarWidth } from './sidebarSetting';
import {
  clampSidebarWidth,
  SIDEBAR_WIDTH,
  sidebarWidthAfterKey,
  widestSidebar,
} from './sidebarWidth';

// The handle is centered on the sidebar's right edge, so its middle is the width now shown.
export function useSidebarResize() {
  const grab = useRef<number | null>(null);

  const widthUnder = (event: PointerEvent<HTMLElement>, offset: number): number =>
    clampSidebarWidth(event.clientX - offset, widestSidebar(window.innerWidth));

  return {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;

      // Or the drag would select the text it passes over.
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);

      const box = event.currentTarget.getBoundingClientRect();
      grab.current = event.clientX - (box.left + box.width / 2);
    },

    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (grab.current !== null) dragSidebarWidth(widthUnder(event, grab.current));
    },

    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      if (grab.current === null) return;

      setSidebarWidth(widthUnder(event, grab.current));
      grab.current = null;
    },

    onPointerCancel: () => {
      grab.current = null;
      dragSidebarWidth(null);
    },

    onDoubleClick: () => setSidebarWidth(SIDEBAR_WIDTH.initial),

    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const width = sidebarWidthAfterKey(
        event.key,
        sidebarWidth(),
        widestSidebar(window.innerWidth),
      );
      if (width === null) return;

      event.preventDefault();
      setSidebarWidth(width);
    },
  };
}
