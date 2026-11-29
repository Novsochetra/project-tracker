import type { Locator, Page } from '@playwright/test';
import { expect, isPhone, test } from './fixtures';
import { seedProject, swipeLeft, tapOpenRow, ticketRow } from './helpers';

// PT-281, PT-288: a swiped-open row closed on any scroll in the page, so the tap meant to close it
// opened the ticket. On iOS the window moves to 0 as a finger lifts and the app puts it back to its
// 1px rest (statusBarTap; the phone project's iPhone user agent gets it too), and the status tabs
// scroll on their own. Neither moves the row.

// Each resolves once its scroll has been heard, which is when the row used to close.
const scrollWindowToTop = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener('scroll', () => resolve(), { once: true });
        window.scrollTo(0, 0);
      }),
  );

const scrollSideways = (track: Locator) =>
  track.evaluate(
    (element) =>
      new Promise<void>((resolve, reject) => {
        // A row that fits sends no scroll event, and waiting for one would only time out.
        if (element.scrollWidth <= element.clientWidth) {
          reject(new Error('The status tabs fit, so they cannot scroll sideways.'));
          return;
        }

        element.addEventListener('scroll', () => resolve(), { once: true });
        element.scrollBy({ left: 40 });
      }),
  );

const windowY = (page: Page) => page.evaluate(() => window.scrollY);

test('a swiped-open row stays open while the window or the status tabs scroll', async ({
  page,
  api,
}, info) => {
  test.skip(!isPhone(info.project.name), 'Rows swipe on phones');
  await seedProject(api, 'Mobile app', 'MOB', [{ title: 'Crash on rotate' }]);
  await page.goto('/p/MOB');
  const row = ticketRow(page, 'MOB-1');
  const labels = page.getByRole('button', { name: 'Labels', exact: true });
  await expect(row).toBeVisible();
  await expect.poll(() => windowY(page)).toBe(1);
  await swipeLeft(row, 250);
  await expect(labels).toBeVisible();

  await scrollWindowToTop(page);
  await expect.poll(() => windowY(page)).toBe(1);
  await scrollSideways(page.getByRole('toolbar', { name: 'Filter tickets' }));
  await expect(labels).toBeVisible();

  await tapOpenRow(page, row);
  await expect(labels).toBeHidden();
  await expect(page).toHaveURL(/\/p\/MOB$/);
  await expect(row).toBeVisible();
});
