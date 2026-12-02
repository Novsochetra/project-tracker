import { useSyncExternalStore } from 'react';
import {
  clampSidebarWidth,
  INITIAL_SIDEBAR,
  parseSidebarSetting,
  SIDEBAR_WIDTH,
  type SidebarSetting,
} from './sidebarWidth';

export const SIDEBAR_STORAGE_KEY = 'tracker.sidebar';

// Used only when storage refuses a write (private mode, blocked site data, full quota), so the
// choice still lasts for the session.
let unsaved: SidebarSetting | null = null;
// The width under a drag: shown at once, saved when the drag ends.
let dragged: number | null = null;
const listeners = new Set<() => void>();

function readStored(): SidebarSetting {
  try {
    return parseSidebarSetting(window.localStorage.getItem(SIDEBAR_STORAGE_KEY));
  } catch {
    return INITIAL_SIDEBAR;
  }
}

function writeStored(setting: SidebarSetting): boolean {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(setting));

    return true;
  } catch {
    return false;
  }
}

const saved = (): SidebarSetting => unsaved ?? readStored();

function save(setting: SidebarSetting): void {
  unsaved = writeStored(setting) ? null : setting;
  listeners.forEach((listener) => listener());
}

export const sidebarWidth = (): number => dragged ?? saved().width;

export const sidebarHidden = (): boolean => saved().hidden;

export function dragSidebarWidth(width: number | null): void {
  dragged = width;
  listeners.forEach((listener) => listener());
}

export function setSidebarWidth(width: number): void {
  dragged = null;
  save({ ...saved(), width: clampSidebarWidth(width) });
}

export function setSidebarHidden(hidden: boolean): void {
  save({ ...saved(), hidden });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);

  return () => listeners.delete(listener);
};

export const useSidebarWidth = (): number =>
  useSyncExternalStore(subscribe, sidebarWidth, () => SIDEBAR_WIDTH.initial);

export const useSidebarHidden = (): boolean =>
  useSyncExternalStore(subscribe, sidebarHidden, () => false);
