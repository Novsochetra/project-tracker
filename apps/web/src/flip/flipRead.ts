import { shows, type FlipAfter, type FlipBefore, type Place, type Span } from './flipPlan';

export const FLIP_KEY = 'data-flip';
export const FLIP_BOX = 'data-flip-box';
export const FLIP_LAYER = 'data-flip-ghosts';
export const FLIP_GHOST = 'data-flip-ghost';

export interface FrameRead extends FlipAfter {
  elements: Map<string, HTMLElement>;
}

export interface FlipSnapshot extends FlipBefore {
  ghostElements: Map<string, HTMLElement>;
  clones: Map<string, HTMLElement>;
}

function boxOf(element: HTMLElement, frame: HTMLElement): string | null {
  const box = element.parentElement?.closest(`[${FLIP_BOX}]`);

  return box && frame.contains(box) ? box.getAttribute(FLIP_KEY) : null;
}

const viewOf = (frame: HTMLElement): Span => {
  const rect = frame.getBoundingClientRect();

  return { top: rect.top, bottom: rect.bottom };
};

// Opacity is read only for what shows: a long list's off-screen rows cost one rectangle each.
function placeOf(element: HTMLElement, frame: HTMLElement, view: Span): Place {
  const rect = element.getBoundingClientRect();
  const place: Place = {
    top: rect.top,
    left: rect.left,
    width: rect.width,
    height: rect.height,
    opacity: 1,
    box: boxOf(element, frame),
    isBox: element.hasAttribute(FLIP_BOX),
  };
  const opacity = shows(place, view) ? Number.parseFloat(getComputedStyle(element).opacity) : 1;
  if (Number.isFinite(opacity)) place.opacity = opacity;

  return place;
}

function byAttribute(frame: HTMLElement, attribute: string): Map<string, HTMLElement> {
  const found = new Map<string, HTMLElement>();
  for (const element of frame.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
    found.set(element.getAttribute(attribute) ?? '', element);
  }

  return found;
}

function placesOf(elements: Map<string, HTMLElement>, frame: HTMLElement, view: Span) {
  return new Map([...elements].map(([key, element]) => [key, placeOf(element, frame, view)]));
}

export function readFrame(frame: HTMLElement): FrameRead {
  const view = viewOf(frame);
  const elements = byAttribute(frame, FLIP_KEY);

  return { view, elements, places: placesOf(elements, frame, view) };
}

// A copy to fade out where the element was. It is no element of the page: no id (an active
// option's id is how the field points at it), no key, nothing a screen reader or tap can reach.
function copyOf(element: HTMLElement): HTMLElement {
  const copy = element.cloneNode(true) as HTMLElement;
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    node.removeAttribute('id');
    node.removeAttribute(FLIP_KEY);
    node.removeAttribute(FLIP_BOX);
  }

  // Its place is measured without its margin: the copy goes exactly there.
  copy.style.margin = '0';

  return copy;
}

// Read just before React changes the frame. Every element on screen is copied, since what leaves
// is gone once React is done; a screenful of rows is cheap to copy.
export function snapshotFrame(frame: HTMLElement): FlipSnapshot {
  const read = readFrame(frame);
  const ghostElements = byAttribute(frame, FLIP_GHOST);
  const clones = new Map<string, HTMLElement>();
  for (const [key, element] of read.elements) {
    const place = read.places.get(key);
    if (place && !place.isBox && shows(place, read.view)) clones.set(key, copyOf(element));
  }

  return {
    view: read.view,
    places: read.places,
    ghosts: placesOf(ghostElements, frame, read.view),
    ghostElements,
    clones,
  };
}

// The layer a leaving element's copy goes in: its box's, so the box's corners and size clip it,
// or the frame's own.
export function layerFor(
  frame: HTMLElement,
  elements: Map<string, HTMLElement>,
  box: string | null,
): HTMLElement | null {
  const owner = (box && elements.get(box)) || frame;

  return owner.querySelector<HTMLElement>(`:scope > [${FLIP_LAYER}]`);
}
