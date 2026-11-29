import type { DropTarget, Status, TicketListItem } from '@tracker/shared';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { haptic } from '../../../gestures';
import { playSound } from '../../../sound';
import { armClickGuard } from './clickGuard';
import {
  DragSession,
  type DragEnvironment,
  type DragListener,
  type DragStart,
} from './DragSession';
import { sameTarget, type Point } from './dropTarget';

export interface DragState {
  ticket: TicketListItem;
  status: Status;
  origin: DragStart;
  target: DropTarget | null;
}

export type StartDrag = (
  event: ReactPointerEvent<HTMLElement>,
  ticket: TicketListItem,
  status: Status,
  fromHandle: boolean,
) => void;

export interface TicketDragEnvironment extends DragEnvironment {
  // Hear each frame's target, and the drop's (null when cancelled) before onDrop.
  follow?: (target: DropTarget | null) => void;
  end?: (target: DropTarget | null) => void;
}

export interface TicketDragOptions {
  environment: (ticket: TicketListItem, press: Point) => TicketDragEnvironment;
  onDrop: (ticket: TicketListItem, target: DropTarget) => void;
}

export type GhostRef = (ghost: HTMLDivElement | null) => void;

export interface TicketDrag {
  drag: DragState | null;
  ghostRef: GhostRef;
  startDrag: StartDrag;
  // Ends the drag without a drop.
  cancel: () => void;
  // Reads the target again under a pointer that hasn't moved.
  refresh: () => void;
}

interface Delta {
  dx: number;
  dy: number;
}

// Grabbing cursor and no text selection everywhere while a ticket is dragged.
const setDocumentDragging = (dragging: boolean): void => {
  document.documentElement.toggleAttribute('data-ticket-drag', dragging);
};

const moveGhost = (ghost: HTMLElement | null, { dx, dy }: Delta): void => {
  if (ghost) ghost.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
};

interface ListenerInput {
  ticket: TicketListItem;
  status: Status;
  touch: boolean;
  setDrag: (update: (current: DragState | null) => DragState | null) => void;
}

interface DragOutputs {
  ghost: RefObject<HTMLDivElement | null>;
  delta: RefObject<Delta>;
  env: TicketDragEnvironment;
}

function dragListener(
  { ticket, status, touch, setDrag }: ListenerInput,
  { ghost, delta, env }: DragOutputs,
  onEnd: (target: DropTarget | null, started: boolean) => void,
): DragListener {
  return {
    onStart: (origin) => {
      delta.current = { dx: 0, dy: 0 };
      setDocumentDragging(true);
      if (touch) {
        haptic('selection');
        playSound('tick');
      }

      setDrag(() => ({ ticket, status, origin, target: null }));
    },
    onFrame: ({ dx, dy, target }) => {
      delta.current = { dx, dy };
      moveGhost(ghost.current, delta.current);
      setDrag((current) =>
        current && !sameTarget(current.target, target) ? { ...current, target } : current,
      );
      env.follow?.(target);
    },
    onEnd: ({ started, target }) => onEnd(target, started),
  };
}

export function useTicketDrag({ environment, onDrop }: TicketDragOptions): TicketDrag {
  const [drag, setDrag] = useState<DragState | null>(null);
  const sessionRef = useRef<DragSession | null>(null);
  const ghost = useRef<HTMLDivElement | null>(null);
  const delta = useRef<Delta>({ dx: 0, dy: 0 });
  const optionsRef = useRef({ environment, onDrop });
  useLayoutEffect(() => {
    optionsRef.current = { environment, onDrop };
  });
  useEffect(() => {
    const sessions = sessionRef;

    return () => sessions.current?.cancel();
  }, []);
  // The ghost can mount after the first frame moved the pointer, so it starts where it should be.
  const ghostRef = useCallback<GhostRef>((element) => {
    ghost.current = element;
    moveGhost(element, delta.current);
  }, []);

  const startDrag = useCallback<StartDrag>((event, ticket, status, fromHandle) => {
    const touch = event.pointerType !== 'mouse';
    if (sessionRef.current || event.button !== 0 || !event.isPrimary) return;
    // Touch and pen drag only from the handle, so rows still scroll and tap (SPEC §7.4).
    if (touch && !fromHandle) return;
    if (fromHandle) event.preventDefault();
    const press = {
      element: event.currentTarget,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      immediate: touch,
    };
    const env = optionsRef.current.environment(ticket, { x: press.x, y: press.y });

    const finish = (target: DropTarget | null, started: boolean) => {
      sessionRef.current = null;
      if (!started) return;
      setDocumentDragging(false);
      armClickGuard();
      setDrag(null);
      env.end?.(target);
      if (target) optionsRef.current.onDrop(ticket, target);
    };

    const position = { ghost, delta, env };
    const listener = dragListener({ ticket, status, touch, setDrag }, position, finish);
    sessionRef.current = new DragSession(press, env, listener);
  }, []);

  const cancel = useCallback(() => sessionRef.current?.cancel(), []);
  const refresh = useCallback(() => sessionRef.current?.refresh(), []);

  return { drag, ghostRef, startDrag, cancel, refresh };
}
