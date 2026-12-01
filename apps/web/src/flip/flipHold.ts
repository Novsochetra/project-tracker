import { fadeGhost } from './flipPlay';

const FLIP_HELD = 'data-flip-held';

// Long enough for a search to come back over a phone's network. Past it, copies a frame holds
// fade, and the frame may say it is still waiting.
export const FLIP_HOLD_MS = 500;

export function releaseGhost(ghost: HTMLElement): void {
  if (!ghost.isConnected || !ghost.hasAttribute(FLIP_HELD)) return;

  ghost.removeAttribute(FLIP_HELD);
  const from = Number.parseFloat(ghost.style.opacity) || 0;
  ghost.style.opacity = '0';
  fadeGhost(ghost, from);
}

// A copy kept as it showed while the frame waits for what replaces it: the rows that come back
// take over from it, so the list changes once instead of emptying and filling again.
export function holdGhost(ghost: HTMLElement, opacity: number): void {
  ghost.setAttribute(FLIP_HELD, '');
  ghost.style.opacity = String(opacity);
  setTimeout(() => releaseGhost(ghost), FLIP_HOLD_MS);
}

export function releaseHeld(frame: HTMLElement): void {
  for (const ghost of frame.querySelectorAll<HTMLElement>(`[${FLIP_HELD}]`)) releaseGhost(ghost);
}
