import { DURATION } from '../../design/motion';

export type ToastKind = 'success' | 'error';

export interface ToastOptions {
  kind?: ToastKind;
  undo?: () => void;
  // Not replaced: a toast shown while it is up waits until it has gone. For a warning that has
  // to be read, such as typed text that can't be kept.
  important?: boolean;
}

export interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
  undo: (() => void) | null;
  important: boolean;
  leaving: boolean;
}

export interface ToastState {
  toast: ToastMessage | null;
  raised: number;
  shielded: boolean;
}

export interface ToastStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ToastState;
  // Returns the toast's id, for dismiss.
  show: (text: string, options?: ToastOptions) => number;
  // Takes a toast away early, once what its Undo would undo is gone (a sheet saved or closed).
  dismiss: (id: number) => void;
  undo: (id: number) => void;
  hold: (id: number, held: boolean) => void;
  raise: () => () => void;
  dispose: () => void;
}

export const TOAST_VISIBLE_MS = DURATION.toast;
export const TOAST_UNDO_MS = DURATION.toastUndo;
export const TOAST_EXIT_MS = DURATION.fast;
// Longer than a double tap, whose second tap lands within about 300 ms of the first.
export const TOAST_SHIELD_MS = 500;

const visibleMs = (toast: ToastMessage): number =>
  toast.undo || toast.important ? TOAST_UNDO_MS : TOAST_VISIBLE_MS;

type Update = (patch: Partial<ToastState>) => void;

// Undo changes or removes the toast under the finger, so the second tap of a double tap would
// land on whatever lies below it.
function createShield(update: Update) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  return {
    raise: () => {
      clearTimeout(timer);
      update({ shielded: true });
      timer = setTimeout(() => update({ shielded: false }), TOAST_SHIELD_MS);
    },
    dispose: () => clearTimeout(timer),
  };
}

function createRaise(read: () => ToastState, update: Update) {
  return () => {
    let active = true;
    update({ raised: read().raised + 1 });

    return () => {
      if (!active) return;

      active = false;
      update({ raised: read().raised - 1 });
    };
  };
}

export function createToastStore(): ToastStore {
  let state: ToastState = { toast: null, raised: 0, shielded: false };
  let nextId = 1;
  let held = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // The latest toast shown while an important one is up.
  let waiting: { id: number; text: string; options: ToastOptions } | null = null;
  const listeners = new Set<() => void>();

  const update: Update = (patch) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const shield = createShield(update);

  const after = (ms: number, run: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  };

  const current = (id: number) => (state.toast?.id === id ? state.toast : null);
  const showing = (id: number) => (current(id)?.leaving ? null : current(id));

  const showNext = () => {
    const next = waiting;
    waiting = null;
    update({ toast: null });
    if (next) present(next.id, next.text, next.options);
  };

  const leave = () => {
    if (state.toast) update({ toast: { ...state.toast, leaving: true } });
    after(TOAST_EXIT_MS, showNext);
  };

  function present(id: number, text: string, options: ToastOptions) {
    const { kind = 'success', undo, important = false } = options;
    const toast = { id, text, kind, undo: undo ?? null, important, leaving: false };
    held = false;
    update({ toast });
    after(visibleMs(toast), leave);
  }

  function show(text: string, options: ToastOptions = {}) {
    const id = nextId++;
    // Also while it fades out, so toasts shown meanwhile keep their order.
    if (state.toast?.important && !options.important) {
      waiting = { id, text, options };
    } else {
      present(id, text, options);
    }

    return id;
  }

  const dismiss = (id: number) => {
    if (waiting?.id === id) {
      waiting = null;
      return;
    }

    if (showing(id)) leave();
  };

  const hold = (id: number, next: boolean) => {
    const toast = showing(id);
    if (!toast || next === held) return;
    held = next;
    if (held) clearTimeout(timer);
    else after(visibleMs(toast), leave);
  };

  // Also while the toast fades out: Undo is still there to be pressed.
  const undo = (id: number) => {
    const toast = current(id);
    if (!toast?.undo) return;
    update({ toast: { ...toast, undo: null } });
    shield.raise();
    toast.undo();
    if (state.toast?.id === id) leave();
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    show,
    dismiss,
    undo,
    hold,
    raise: createRaise(() => state, update),
    dispose: () => {
      clearTimeout(timer);
      shield.dispose();
    },
  };
}
