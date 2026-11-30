import { expect, isPhone, test } from './fixtures';
import { seedProject, ticketRow } from './helpers';

const many = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ title: `Search item ${i + 1}` }));

// PT-300: the phone's search field rode on the keyboard, jumped after it and kept the list from
// scrolling. It is now a layer with the field at the top and results that scroll on their own.
test.describe('phone search', () => {
  test('opens a layer with the field at the top and scrolling results', async ({
    page,
    api,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'A phone');
    await seedProject(api, 'Mobile app', 'MOB', [...many(24), { title: 'Login crash' }]);
    await page.goto('/p/MOB');
    await expect(ticketRow(page, 'MOB-25')).toBeVisible();

    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const layer = page.getByRole('dialog', { name: 'Search tickets' });
    const field = layer.getByRole('searchbox', { name: 'Search tickets' });
    await expect(field).toBeFocused();
    expect((await field.boundingBox())!.y).toBeLessThan(80);
    await expect(layer.getByRole('list', { name: 'Recent' }).getByRole('button')).toHaveCount(10);

    await field.fill('item');
    const results = layer.getByRole('list', { name: 'Tickets' });
    await expect(results.getByRole('button')).toHaveCount(24);
    await expect(layer.getByRole('button', { name: /^MOB-25\b/ })).toHaveCount(0);
    // Mobile WebKit takes no mouse wheel; the browser's own scroll to the last row shows the
    // results scroll in their own scroller and reach it.
    const scroller = results.locator('xpath=..');
    const last = results.getByRole('button', { name: /^MOB-1\b/ });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await page.screenshot({ path: info.outputPath('phone-search.png') });

    await results.getByRole('button', { name: /^MOB-3\b/ }).click();
    await expect(page).toHaveURL(/\/p\/MOB\/3$/);
    await page.goBack();
    await expect(field).toHaveValue('item');

    await layer.getByRole('button', { name: 'Cancel' }).click();
    await expect(layer).toBeHidden();
    const capsule = page.getByRole('button', { name: 'Search', exact: true });
    await expect(capsule).toBeVisible();
    await expect(capsule).toBeFocused();
    await expect(ticketRow(page, 'MOB-25')).toBeVisible();
  });
});
