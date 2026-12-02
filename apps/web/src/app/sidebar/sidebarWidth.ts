// The sidebar's element, which its resize handle says it controls.
export const SIDEBAR_ID = 'sidebar';

export const SIDEBAR_WIDTH = { min: 200, initial: 240, max: 420, step: 16 } as const;

// A wide sidebar chosen on a big screen never takes more than this share of a small window.
export const SIDEBAR_WINDOW_SHARE = 0.4;

export interface SidebarSetting {
  width: number;
  hidden: boolean;
}

export const INITIAL_SIDEBAR: SidebarSetting = { width: SIDEBAR_WIDTH.initial, hidden: false };

export const widestSidebar = (windowWidth: number): number =>
  Math.max(
    SIDEBAR_WIDTH.min,
    Math.min(SIDEBAR_WIDTH.max, Math.floor(windowWidth * SIDEBAR_WINDOW_SHARE)),
  );

export const clampSidebarWidth = (width: number, widest: number = SIDEBAR_WIDTH.max): number =>
  Math.round(Math.min(widest, Math.max(SIDEBAR_WIDTH.min, width)));

export function parseSidebarSetting(raw: string | null): SidebarSetting {
  try {
    const parsed: unknown = JSON.parse(raw ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) return INITIAL_SIDEBAR;

    const { width, hidden } = parsed as Record<string, unknown>;

    return {
      width:
        typeof width === 'number' && Number.isFinite(width)
          ? clampSidebarWidth(width)
          : SIDEBAR_WIDTH.initial,
      hidden: hidden === true,
    };
  } catch {
    return INITIAL_SIDEBAR;
  }
}

// The keys of a window splitter (WAI-ARIA): the arrows step, Home and End go to the limits.
export function sidebarWidthAfterKey(key: string, width: number, widest: number): number | null {
  switch (key) {
    case 'ArrowLeft':
      return clampSidebarWidth(width - SIDEBAR_WIDTH.step, widest);
    case 'ArrowRight':
      return clampSidebarWidth(width + SIDEBAR_WIDTH.step, widest);
    case 'Home':
      return SIDEBAR_WIDTH.min;
    case 'End':
      return widest;
    default:
      return null;
  }
}

export const sidebarCssWidth = (width: number): string =>
  `min(${width}px, ${SIDEBAR_WINDOW_SHARE * 100}vw)`;
