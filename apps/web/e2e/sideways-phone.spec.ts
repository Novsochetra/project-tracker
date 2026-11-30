import type { Locator, Page } from '@playwright/test';
import { expect, isPhone, test } from './fixtures';
import { seedProject, showView, ticketRow } from './helpers';

// PT-84's review: an iPhone held sideways in Safari leaves about 300px of height for the page
// (874×296 on an iPhone 17 Pro, under Safari's address and tab bars). The project screen's two
// filter rows took it all, so no ticket showed without scrolling, and on the board the cards began
// under the bottom bar. Sideways, the bars are only as tall as their buttons, the status tabs have
// one row of their own, and the board drops its pager row.

test.use({
  viewport: { width: 874, height: 296 },
  contextOptions: { screen: { width: 402, height: 874 } },
});

const bottomBar = (page: Page) => page.locator('[data-stack-path="/p/MOB"] [data-bottom-bar]');

async function aboveTheBar(page: Page, target: Locator): Promise<number> {
  const barTop = (await bottomBar(page).boundingBox())!.y;
  const box = (await target.boundingBox())!;

  return barTop - box.y;
}

test.describe('a phone held sideways in Safari', () => {
  test('shows tickets on the project screen and cards on the board without scrolling', async ({
    page,
    api,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'A phone');
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'Crash when rotating the profile screen' },
      { title: 'Dark mode colors for Settings' },
    ]);
    await page.goto('/p/MOB');
    const row = ticketRow(page, 'MOB-\\d+');
    await expect(row).toBeVisible();
    const rowHeight = (await row.boundingBox())!.height;
    expect(await aboveTheBar(page, row)).toBeGreaterThanOrEqual(rowHeight);

    await showView(page, 'Board');
    const card = page
      .locator('[data-board] [data-drop-group]')
      .first()
      .getByRole('button', { name: /^MOB-\d+\b/ })
      .first();
    await expect(card).toBeVisible();
    // The card's key and title show above the bar.
    expect(await aboveTheBar(page, card)).toBeGreaterThanOrEqual(48);
  });
});

// PT-84's second review: on one row, the search and the List/Board switch shrank below their own
// width and the switch ran off the right edge of small phones held sideways, or under a notched
// phone's camera. Since PT-296 the search and New ticket share the bottom bar, which keeps clear of
// both edges, and List/Board is in •••.
async function bottomToolsFit(page: Page, inset = 0): Promise<void> {
  await page.goto('/p/MOB');
  const search = page.getByRole('button', { name: 'Search', exact: true });
  const newTicket = page.getByRole('button', { name: 'New ticket', exact: true });
  await expect(search).toBeVisible();
  const width = page.viewportSize()!.width;
  const searchBox = (await search.boundingBox())!;
  const buttonBox = (await newTicket.boundingBox())!;
  expect(searchBox.x).toBeGreaterThanOrEqual(inset);
  expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(width - inset);
  expect(searchBox.x + searchBox.width).toBeLessThanOrEqual(buttonBox.x);
  await showView(page, 'Board');
}

test.describe('a small phone held sideways', () => {
  test.use({
    viewport: { width: 667, height: 375 },
    contextOptions: { screen: { width: 375, height: 667 } },
  });

  test('keeps the search and New ticket on screen', async ({ page, api }, info) => {
    test.skip(!isPhone(info.project.name), 'A phone');
    await seedProject(api, 'Mobile app', 'MOB', [{ title: 'Date picker' }]);
    await bottomToolsFit(page);
  });
});

test.describe('a notched phone held sideways', () => {
  test.use({
    viewport: { width: 844, height: 390 },
    contextOptions: { screen: { width: 390, height: 844 } },
    isMobile: true,
    hasTouch: true,
  });

  test('keeps the search and New ticket clear of the camera', async ({ page, api }, info) => {
    test.skip(
      info.project.name !== 'desktop',
      'Chromium: safe-area insets are a DevTools override',
    );
    await seedProject(api, 'Mobile app', 'MOB', [{ title: 'Date picker' }]);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 0, right: 47, bottom: 21, left: 47 },
    });
    await bottomToolsFit(page, 47);
  });
});
