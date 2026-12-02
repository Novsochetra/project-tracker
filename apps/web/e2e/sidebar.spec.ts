import type { Page } from '@playwright/test';
import { expect, test, usesPhoneLayout } from './fixtures';
import { seedProject } from './helpers';

const sidebar = (page: Page) => page.getByRole('complementary', { name: 'Projects' });
const handle = (page: Page) => page.getByRole('separator', { name: 'Resize sidebar' });
const sidebarWidth = async (page: Page) => (await sidebar(page).boundingBox())?.width;
const contentLeft = async (page: Page) => (await page.locator('main').boundingBox())?.x;

async function dragHandleTo(page: Page, x: number): Promise<void> {
  const box = (await handle(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, 300);
  await page.mouse.down();
  await page.mouse.move(x, 320, { steps: 5 });
  await page.mouse.up();
}

test.describe('the desktop sidebar', () => {
  test.beforeEach(async ({ page, api }) => {
    await seedProject(api, 'Mobile app', 'MOB');
    await page.goto('/p/MOB');
    test.skip(await usesPhoneLayout(page), 'a phone has no sidebar');
    await expect(sidebar(page)).toBeVisible();
  });

  test('is resized by dragging its edge, within its limits, and stays so', async ({ page }) => {
    expect(await sidebarWidth(page)).toBe(240);

    await dragHandleTo(page, 330);
    expect(await sidebarWidth(page)).toBe(330);
    expect(await contentLeft(page)).toBe(330);
    await expect(handle(page)).toHaveAttribute('aria-valuenow', '330');

    await page.reload();
    await expect(sidebar(page)).toBeVisible();
    expect(await sidebarWidth(page)).toBe(330);

    await dragHandleTo(page, 1100);
    expect(await sidebarWidth(page)).toBe(420);

    await dragHandleTo(page, 10);
    expect(await sidebarWidth(page)).toBe(200);
  });

  test('is resized from the keyboard, and reset by a double click', async ({ page }) => {
    await handle(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => sidebarWidth(page)).toBe(256);

    await page.keyboard.press('End');
    await expect.poll(() => sidebarWidth(page)).toBe(420);

    await handle(page).dblclick();
    await expect.poll(() => sidebarWidth(page)).toBe(240);
  });

  test('hides and shows, giving the content its room, and stays hidden', async ({ page }) => {
    await page.getByRole('button', { name: 'Hide sidebar' }).click();
    const show = page.getByRole('button', { name: 'Show sidebar' });
    await expect(show).toBeFocused();
    await expect(sidebar(page)).toBeHidden();
    await expect.poll(() => contentLeft(page)).toBe(0);
    await expect(handle(page)).toBeHidden();

    await page.reload();
    await expect(show).toBeVisible();
    await expect(sidebar(page)).toBeHidden();
    expect(await contentLeft(page)).toBe(0);

    // Nothing in the hidden sidebar takes the keyboard: the first stop is the way back.
    await page.keyboard.press('Tab');
    await expect(show).toBeFocused();

    await show.click();
    await expect(sidebar(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hide sidebar' })).toBeFocused();
    await expect.poll(() => contentLeft(page)).toBe(240);
    await expect(show).toBeHidden();
  });
});
