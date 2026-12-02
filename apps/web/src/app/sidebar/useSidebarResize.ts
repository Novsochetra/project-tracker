import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { dragSidebarWidth, setSidebarWidth, useSidebarWidth } from './sidebarSetting';
import {
  clampSidebarWidth,
  SIDEBAR_WIDTH,
  sidebarWidthAfterKey,
  widestSidebar,
} from './sidebarWidth';

interface Grab {
  pointerId: number;
  // From the pointer to the sidebar's edge, so the edge doesn't jump to the pointer.
  offset: number;
  moved: boolean;
}

function subscribeToWindowWidth(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);

  return () => window.removeEventListener('resize', onChange);
}

// The width CSS's vw goes by. window.innerWidth shrinks under a pinch zoom on iOS, which would
// narrow a zoomed iPad's sidebar on the next drag.
const useWindowWidth = (): number =>
  useSyncExternalStore(
    subscribeToWindowWidth,
    () => document.documentElement.clientWidth,
    () => 0,
  );

// The widths the handle says and steps from are the ones on screen: a width saved on a bigger
// screen is shown narrower in a small window, and stays saved until the person changes it here.
export function useSidebarResize() {
  const saved = useSidebarWidth();
  const widest = widestSidebar(useWindowWidth());
  const shown = Math.min(saved, widest);
  const grab = useRef<Grab | null>(null);

  const widthUnder = (event: PointerEvent<HTMLElement>, offset: number): number =>
    clampSidebarWidth(event.clientX - offset, widest);

  const drop = () => {
    grab.current = null;
    dragSidebarWidth(null);
  };

  // The handle goes mid-drag when the window turns phone-sized.
  useEffect(
    () => () => {
      if (grab.current) drop();
    },
    [],
  );

  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // Control-click is the Mac's right click: its menu would take the release. A second finger
      // must not take over a drag either: its release would leave the first one stuck.
      if (event.button !== 0 || event.ctrlKey || grab.current) return;

      // Or the drag would select the text it passes over.
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);

      // The handle is centered on the sidebar's right edge, so its middle is the width shown.
      const box = event.currentTarget.getBoundingClientRect();
      grab.current = {
        pointerId: event.pointerId,
        offset: event.clientX - (box.left + box.width / 2),
        moved: false,
      };
    },

    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const held = grab.current;
      if (!held || event.pointerId !== held.pointerId) return;

      // The release went elsewhere (a menu, another window): nothing is being dragged.
      if ((event.buttons & 1) === 0) {
        drop();

        return;
      }

      held.moved = true;
      dragSidebarWidth(widthUnder(event, held.offset));
    },

    // A press without a move is a click, or half of the double click that resets: it saves
    // nothing, or it would save the narrower width a small window shows.
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const held = grab.current;
      if (!held || event.pointerId !== held.pointerId) return;

      grab.current = null;
      if (held.moved) setSidebarWidth(widthUnder(event, held.offset));
    },

    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      if (grab.current?.pointerId === event.pointerId) drop();
    },

    // After a release this finds no grab; with one, the system took the pointer away.
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
      if (grab.current?.pointerId === event.pointerId) drop();
    },

    onDoubleClick: () => setSidebarWidth(SIDEBAR_WIDTH.initial),

    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      // Alt and Command with an arrow are the browser's Back and Forward.
      if (event.altKey || event.ctrlKey || event.metaKey) return;

      const width = sidebarWidthAfterKey(event.key, shown, widest);
      if (width === null) return;

      event.preventDefault();
      if (width !== shown) setSidebarWidth(width);
    },
  };

  return { shown, widest, handlers };
}
