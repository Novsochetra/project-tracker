import { describe, expect, it } from 'vitest';
import { phoneRule, pixels } from './phoneCss';

const BAR = 'navigation/BottomBar.module.css';
const SEARCH = 'features/project/BottomSearch.module.css';
const GUTTERS = 2 * 16;
// What "Search", its icon and the clear button need, the desktop field's minimum.
const SEARCH_ROOM = 160;

// At 320px the search field's 160px minimum, the 8px gap and the 132px List/Board switch took
// 300px of the 288px between the gutters, leaving the switch 4px from the edge. Since PT-296 a
// phone has no List/Board switch on the screen; the search shares the bottom bar with New ticket
// and gives way to it.
describe('regression: 320px phones keep the bottom search inside the gutters', () => {
  it('fits the search and New ticket between 16px gutters', () => {
    const search = phoneRule(SEARCH, 'label.search', 320);
    expect(pixels(search.get('min-width'))).toBe(0);
    const button = pixels(search.get('min-height'));
    const gap = pixels(phoneRule(BAR, '.bar', 320).get('gap'));
    expect(button).toBe(56);
    expect(320 - GUTTERS - gap - button).toBeGreaterThanOrEqual(SEARCH_ROOM);
  });
});
