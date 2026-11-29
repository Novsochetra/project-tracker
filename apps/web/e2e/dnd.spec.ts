import type { Locator, Page } from '@playwright/test';
import { expect, isPhone, test } from './fixtures';
import { activity, group, resting, seedProject, ticketRow, toast } from './helpers';

const keysIn = (section: Locator): Promise<string[]> =>
  section
    .locator('[data-drop-row]')
    .evaluateAll((rows) => rows.map((row) => /[A-Z]+-\d+/.exec(row.textContent ?? '')?.[0] ?? ''));

const shiftOf = (page: Page, key: string): Promise<number> =>
  page
    .locator('[data-drop-row]', { has: ticketRow(page, key) })
    .evaluate((row) => new DOMMatrixReadOnly(getComputedStyle(row).transform).m42);

// Playwright can't drive a touch drag in WebKit, so the finger is synthetic touch pointer events
// on the handle, which bubble to the drag's window listeners.
async function fingerOnHandle(page: Page, key: string) {
  const handle = page.getByRole('button', { name: `Move ${key}. Drag, or use the arrow keys.` });
  const box = await handle.boundingBox();
  if (!box) throw new Error('The handle is not on screen.');
  const base = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 };
  const at = (y: number) => ({ ...base, clientX: box.x + box.width / 2, clientY: y });
  await handle.dispatchEvent('pointerdown', at(box.y + box.height / 2));

  return {
    moveTo: async (y: number) => {
      for (let step = 0; step < 6; step += 1) await handle.dispatchEvent('pointermove', at(y));
    },
    // The handle may be gone by then (its ticket deleted mid-drag); the lift reaches the window.
    lift: (y: number) => page.locator('body').dispatchEvent('pointerup', at(y)),
  };
}

// A held ticket: a finger on its handle on phones, the mouse on its row elsewhere.
async function holdTicket(page: Page, key: string, phone: boolean) {
  if (phone) return fingerOnHandle(page, key);

  const box = await ticketRow(page, key).boundingBox();
  if (!box) throw new Error('The row is not on screen.');
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height / 2 + 12, { steps: 3 });

  return {
    moveTo: (y: number) => page.mouse.move(x, y, { steps: 4 }),
    lift: () => page.mouse.up(),
  };
}

const rowHeight = async (page: Page, key: string): Promise<number> =>
  (await page.locator('[data-drop-row]', { has: ticketRow(page, key) }).boundingBox())?.height ?? 0;

interface ShownRow {
  key: string;
  top: number;
  bottom: number;
}

// The rows of a group where they show, offsets included, top to bottom.
const shownRows = (section: Locator): Promise<ShownRow[]> =>
  section.locator('[data-drop-row]').evaluateAll((rows) =>
    rows
      .map((row) => {
        const box = row.getBoundingClientRect();
        const key = /[A-Z]+-\d+/.exec(row.textContent ?? '')?.[0] ?? '';

        return { key, top: box.top, bottom: box.bottom };
      })
      .sort((above, below) => above.top - below.top),
  );

async function dragTo(page: Page, source: Locator, target: Locator): Promise<void> {
  const from = await source.boundingBox();
  if (!from) throw new Error('Missing source box');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 12, { steps: 3 });
  // Empty groups open drop zones once the drag starts, which moves the target down.
  await page.waitForTimeout(250);
  const to = await target.boundingBox();
  if (!to) throw new Error('Missing target box');
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 4, { steps: 12 });
  await page.mouse.up();
}

test.describe('drag and drop', () => {
  test('dragging a row into another group changes its status', async ({ page, api }, info) => {
    test.skip(isPhone(info.project.name), 'Mouse drag is desktop only');
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'Ready to ship' },
      { title: 'Already done', status: 'Done' },
    ]);
    await page.goto('/p/MOB');
    await dragTo(page, ticketRow(page, 'MOB-1'), group(page, 'Done'));
    await expect(group(page, 'Done')).toContainText('Ready to ship');
    await expect(toast(page, 'MOB-1 moved to Done')).toBeVisible();
    await ticketRow(page, 'MOB-1').click();
    await expect(activity(page)).toContainText('You changed status to Done');
  });

  test('the rows slide aside while a row is dragged, and it drops into the gap', async ({
    page,
    api,
  }, info) => {
    test.skip(isPhone(info.project.name), 'Mouse drag is desktop only');
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'One' },
      { title: 'Two' },
      { title: 'Three' },
    ]);
    await page.goto('/p/MOB');
    const todo = group(page, 'To do');
    await expect(todo.locator('[data-drop-row]')).toHaveCount(3);
    const [first, second, third] = await keysIn(todo);
    if (!first || !second || !third) throw new Error('Missing rows');

    const from = await ticketRow(page, first).boundingBox();
    const past = await ticketRow(page, second).boundingBox();
    if (!from || !past) throw new Error('Missing row boxes');
    const x = from.x + from.width / 2;
    await page.mouse.move(x, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, from.y + from.height / 2 + 12, { steps: 3 });
    await page.mouse.move(x, past.y + past.height - 4, { steps: 8 });
    // The row it passed slid up into its place, and the one below stayed.
    await expect.poll(() => shiftOf(page, second)).toBeCloseTo(-from.height, 0);
    expect(await shiftOf(page, third)).toBe(0);

    await page.mouse.up();
    await expect.poll(() => keysIn(todo)).toEqual([second, first, third]);
    await expect.poll(() => shiftOf(page, second)).toBe(0);
  });

  test('a finger on the handle opens a gap in the group it enters', async ({ page, api }, info) => {
    test.skip(!isPhone(info.project.name), 'Touch drag is the phone list');
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'Moving', status: 'To do' },
      { title: 'Staying', status: 'In progress' },
      // To do keeps a row, so it stays shown after the drop and In progress doesn't move up.
      { title: 'Left behind', status: 'To do' },
    ]);
    await page.goto('/p/MOB');
    const progress = group(page, 'In progress');
    const staying = await ticketRow(page, 'MOB-2').boundingBox();
    if (!staying) throw new Error('Missing row box');

    const finger = await fingerOnHandle(page, 'MOB-1');
    // To do folds away above In progress as the finger arrives, so aim at its upper part.
    await finger.moveTo(staying.y - 20);
    await expect.poll(() => shiftOf(page, 'MOB-2')).toBeGreaterThan(40);
    await expect(progress.locator('[data-group-end]')).not.toHaveCSS('padding-top', '0px');

    const shown = await ticketRow(page, 'MOB-2').boundingBox();
    await finger.lift(staying.y - 20);
    await expect.poll(() => keysIn(progress)).toEqual(['MOB-1', 'MOB-2']);
    await expect(toast(page, 'MOB-1 moved to In progress')).toBeVisible();
    await expect
      .poll(async () => (await ticketRow(page, 'MOB-2').boundingBox())?.y)
      .toBeCloseTo(shown?.y ?? 0, 0);
  });

  test('a click without moving opens the ticket', async ({ page, api }) => {
    await seedProject(api, 'Mobile app', 'MOB', [{ title: 'Just open me' }]);
    await page.goto('/p/MOB');
    await ticketRow(page, 'MOB-1').click();
    await expect(page).toHaveURL(/\/p\/MOB\/1$/);
  });

  test('arrow keys on the handle move a ticket across groups', async ({ page, api }, info) => {
    test.skip(isPhone(info.project.name), 'Keyboard moves are tested on desktop');
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'First', status: 'To do' },
      { title: 'Second', status: 'In progress' },
    ]);
    await page.goto('/p/MOB');
    const handle = page.getByRole('button', { name: 'Move MOB-1. Drag, or use the arrow keys.' });
    await handle.focus();
    await page.keyboard.press('ArrowDown');
    await expect(group(page, 'In progress')).toContainText('First');
    await expect(toast(page, 'MOB-1 moved to In progress')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Move MOB-1. Drag, or use the arrow keys.' }),
    ).toBeFocused();
  });

  test('a ticket an agent adds under the drag takes its place beside the gap', async ({
    page,
    api,
    agent,
  }, info) => {
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'Moving', status: 'To do' },
      { title: 'Left behind', status: 'To do' },
      { title: 'First', status: 'In progress' },
      { title: 'Second', status: 'In progress' },
    ]);
    await page.goto('/p/MOB');
    const progress = group(page, 'In progress');
    await expect(progress.locator('[data-drop-row]')).toHaveCount(2);
    const [, second] = await keysIn(progress);
    const below = await ticketRow(page, second ?? '').boundingBox();
    const fold = await rowHeight(page, 'MOB-1');
    if (!second || !below) throw new Error('Missing rows');

    // Entering In progress folds MOB-1 away above it, and the next move reads the list as it then
    // lies: the gap opens before the second row.
    const hold = await holdTicket(page, 'MOB-1', isPhone(info.project.name));
    const y = below.y - fold + 2;
    await hold.moveTo(below.y + 2);
    await hold.moveTo(y);
    await expect.poll(() => shiftOf(page, second)).toBeGreaterThan(40);

    const { statuses } = await api.getBoard('MOB');
    const statusId = statuses.find((status) => status.name === 'In progress')?.id;
    await agent.createTicket('MOB', { title: 'Arrived', statusId });
    await expect(progress.locator('[data-drop-row]')).toHaveCount(3);
    await resting(async () => (await shownRows(progress)).reduce((sum, row) => sum + row.top, 0));

    // No row sits over another or under the ticket, which lands between the rows around it.
    const rows = await shownRows(progress);
    rows.slice(1).forEach((row, index) => {
      expect(row.top).toBeGreaterThanOrEqual((rows[index]?.bottom ?? 0) - 1);
    });
    expect(rows.some((row) => row.top <= y && y < row.bottom)).toBe(false);
    const after = rows.filter((row) => row.bottom <= y).at(-1)?.key;
    const before = rows.find((row) => row.top > y)?.key;

    await hold.lift(y);
    const order = [after, 'MOB-1', before].filter((key) => key !== undefined);
    await expect.poll(async () => (await keysIn(progress)).join()).toContain(order.join());
  });

  test('a ticket deleted while it is dragged ends the drag', async ({ page, api }, info) => {
    await seedProject(api, 'Mobile app', 'MOB', [
      { title: 'Moving', status: 'To do' },
      { title: 'Left behind', status: 'To do' },
      { title: 'Staying', status: 'In progress' },
    ]);
    await page.goto('/p/MOB');
    const staying = await ticketRow(page, 'MOB-3').boundingBox();
    const fold = await rowHeight(page, 'MOB-1');
    if (!staying) throw new Error('Missing row box');

    const hold = await holdTicket(page, 'MOB-1', isPhone(info.project.name));
    const y = staying.y - fold + 2;
    await hold.moveTo(staying.y + 2);
    await hold.moveTo(y);
    await expect.poll(() => shiftOf(page, 'MOB-3')).toBeGreaterThan(40);

    await api.deleteTicket('MOB-1');
    await expect(page.locator('html')).not.toHaveAttribute('data-ticket-drag');
    await expect(page.getByText('Moving')).toHaveCount(0);
    await expect.poll(() => shiftOf(page, 'MOB-3')).toBe(0);
    await expect(page.getByText(/Drop here/)).toHaveCount(0);

    await hold.lift(y);
    await expect(group(page, 'In progress').locator('[data-drop-row]')).toHaveCount(1);
  });
});
