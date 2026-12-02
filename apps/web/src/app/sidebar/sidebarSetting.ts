import { useSyncExternalStore } from 'react';
import {
  clampSidebarWidth,
  INITIAL_SIDEBAR,
  parseSidebarSetting,
  SIDEBAR_WIDTH,
  type SidebarSetting,
} from './sidebarWidth';

export const SIDEBAR_STORAGE_KEY = 'tracker.sidebar';

// Read once and kept here, so every part that shows the sidebar sees one setting: read from
// storage each time, a part that rendered later than another saw a newer write of another tab,
// and the sidebar was hidden with no button left to show it (PT-304's review).
let setting: SidebarSetting | null = null;
// Storage refused the last write, so memory holds what storage doesn't.
let unsaved = false;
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

const current = (): SidebarSetting => (setting ??= readStored());

const tell = () => listeners.forEach((listener) => listener());

// A write that storage refuses (private mode, blocked site data, full quota) still holds for the
// visit, since the setting lives here.
function save(next: SidebarSetting): void {
  setting = next;
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify(next));
    unsaved = false;
  } catch {
    unsaved = true;
  }

  tell();
}

// Another tab saved the setting, or cleared the site's storage (a null key).
function followOtherTab(event: StorageEvent): void {
  if (event.key !== null && event.key !== SIDEBAR_STORAGE_KEY) return;

  setting = readStored();
  tell();
}

export const sidebarWidth = (): number => dragged ?? current().width;

export const sidebarHidden = (): boolean => current().hidden;

export const sidebarDragged = (): boolean => dragged !== null;

export function dragSidebarWidth(width: number | null): void {
  dragged = width;
  tell();
}

export function setSidebarWidth(width: number): void {
  dragged = null;
  save({ ...current(), width: clampSidebarWidth(width) });
}

// Hiding ends a drag: its handle goes with the sidebar.
export function setSidebarHidden(hidden: boolean): void {
  dragged = null;
  save({ ...current(), hidden });
}

// While nothing shows the sidebar (a phone-sized window, the sign-in screen) nothing listens, so
// the first part back reads storage again for what another tab saved meanwhile.
function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    window.addEventListener('storage', followOtherTab);
    if (!unsaved) setting = null;
  }

  listeners.add(listener);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', followOtherTab);
  };
}

export const useSidebarWidth = (): number =>
  useSyncExternalStore(subscribe, sidebarWidth, () => SIDEBAR_WIDTH.initial);

export const useSidebarHidden = (): boolean =>
  useSyncExternalStore(subscribe, sidebarHidden, () => false);

export const useSidebarDragged = (): boolean =>
  useSyncExternalStore(subscribe, sidebarDragged, () => false);
