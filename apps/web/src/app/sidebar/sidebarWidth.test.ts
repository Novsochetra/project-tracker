import { describe, expect, it } from 'vitest';
import {
  clampSidebarWidth,
  INITIAL_SIDEBAR,
  parseSidebarSetting,
  SIDEBAR_WIDTH,
  sidebarCssWidth,
  sidebarWidthAfterKey,
  widestSidebar,
} from './sidebarWidth';

describe('sidebar width', () => {
  it('stays between its limits, in whole pixels', () => {
    expect(clampSidebarWidth(20)).toBe(SIDEBAR_WIDTH.min);
    expect(clampSidebarWidth(5000)).toBe(SIDEBAR_WIDTH.max);
    expect(clampSidebarWidth(301.6)).toBe(302);
    expect(clampSidebarWidth(400, 320)).toBe(320);
  });

  it('never takes more than two fifths of a small window, nor less than its smallest', () => {
    expect(widestSidebar(1280)).toBe(SIDEBAR_WIDTH.max);
    expect(widestSidebar(800)).toBe(320);
    expect(widestSidebar(400)).toBe(SIDEBAR_WIDTH.min);
  });

  it('is capped by the window in CSS too, for a width saved on a bigger screen', () => {
    expect(sidebarCssWidth(420)).toBe('min(420px, 40vw)');
  });
});

describe('a stored sidebar setting', () => {
  it('reads what was saved', () => {
    expect(parseSidebarSetting('{"width":300,"hidden":true}')).toEqual({
      width: 300,
      hidden: true,
    });
  });

  it.each([null, '', 'nonsense', '[]', '"wide"', '42', 'null'])(
    'starts open at the usual width for %j',
    (raw) => {
      expect(parseSidebarSetting(raw)).toEqual(INITIAL_SIDEBAR);
    },
  );

  it('keeps what it can read of a damaged setting', () => {
    expect(parseSidebarSetting('{"width":"wide","hidden":true}')).toEqual({
      width: SIDEBAR_WIDTH.initial,
      hidden: true,
    });
    expect(parseSidebarSetting('{"width":9000,"hidden":"yes"}')).toEqual({
      width: SIDEBAR_WIDTH.max,
      hidden: false,
    });
    expect(parseSidebarSetting('{"width":null}')).toEqual(INITIAL_SIDEBAR);
  });
});

describe('the resize handle’s keys', () => {
  it('steps with the arrows and stops at the limits', () => {
    expect(sidebarWidthAfterKey('ArrowRight', 240, 420)).toBe(256);
    expect(sidebarWidthAfterKey('ArrowLeft', 240, 420)).toBe(224);
    expect(sidebarWidthAfterKey('ArrowLeft', 204, 420)).toBe(SIDEBAR_WIDTH.min);
    expect(sidebarWidthAfterKey('ArrowRight', 310, 320)).toBe(320);
  });

  it('jumps to the limits with Home and End', () => {
    expect(sidebarWidthAfterKey('Home', 300, 420)).toBe(SIDEBAR_WIDTH.min);
    expect(sidebarWidthAfterKey('End', 300, 320)).toBe(320);
  });

  it('leaves every other key to the page', () => {
    expect(sidebarWidthAfterKey('Tab', 300, 420)).toBeNull();
    expect(sidebarWidthAfterKey('a', 300, 420)).toBeNull();
  });
});
