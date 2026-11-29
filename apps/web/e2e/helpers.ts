import type { Locator, Page } from '@playwright/test';
import type { TrackerClient } from '@tracker/client';
import { instructionsBlock, labelsOf, type Priority } from '@tracker/shared';
import { expect } from './fixtures';

export interface TicketSeed {
  title: string;
  status?: string;
  priority?: Priority;
  description?: string;
  assignee?: string;
  due?: string;
}

export async function seedProject(
  api: TrackerClient,
  name: string,
  key: string,
  tickets: TicketSeed[] = [],
): Promise<void> {
  const { statuses } = await api.createProject({ name, key, repo: '~/code/demo' });
  for (const ticket of tickets) {
    await api.createTicket(key, {
      title: ticket.title,
      description: ticket.description ?? '',
      priority: ticket.priority ?? 'medium',
      assignee: ticket.assignee ?? '',
      due: ticket.due ?? '',
      statusId: statuses.find((status) => status.name === (ticket.status ?? 'To do'))?.id,
    });
  }
}

// What get_ticket tells an agent before the ticket (apps/agent's formatTicket).
export async function agentInstructions(api: TrackerClient, ticketKey: string): Promise<string> {
  const detail = await api.getTicket(ticketKey);
  const labels = labelsOf(detail.labels ?? [], detail.ticket.labelIds);

  return instructionsBlock(detail.project, '##', labels).join('\n');
}

export const group = (page: Page, statusName: string) =>
  page.getByRole('region', { name: statusName, exact: true });

export const ticketRow = (page: Page, key: string) =>
  page.getByRole('button', { name: new RegExp(`^${key}\\b`) }).first();

export const toast = (page: Page, text: string) => page.getByText(text, { exact: true });

// Playwright can't drive a touch drag in WebKit, so the swipe is synthetic touch pointer events.
export async function swipeLeft(row: Locator, distance = 120): Promise<void> {
  const box = await row.boundingBox();
  if (!box) throw new Error('The row is not on screen.');
  const start = box.x + box.width - 24;
  const base = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0 };
  const at = (x: number) => ({ ...base, clientX: x, clientY: box.y + box.height / 2 });
  await row.dispatchEvent('pointerdown', at(start));
  for (let step = 1; step <= distance / 10; step += 1) {
    await row.dispatchEvent('pointermove', at(start - step * 10));
  }

  await row.dispatchEvent('pointerup', at(start - distance));
}

// Every tap target is at least 44px each way (--touch-target, docs/ui-guidelines.md). A box read
// while a transform moves it by a fraction of a pixel, as the stack's first-load shift does, comes back
// through float math: a 44px status tab read 43.99999237 (PT-265). Layout sizes come in 1/64px
// steps in WebKit and Chromium, so a box really short of 44 reads 43.984 or less, which this
// allowance still catches.
const TOUCH_TARGET = 44;
const FLOAT_READ_ERROR = 0.01;

export function expectTallEnoughToTap(size: { height: number }, label?: string): void {
  expect(size.height, label).toBeGreaterThanOrEqual(TOUCH_TARGET - FLOAT_READ_ERROR);
}

export function expectBigEnoughToTap(
  size: { width: number; height: number },
  label?: string,
): void {
  expect(size.width, label).toBeGreaterThanOrEqual(TOUCH_TARGET - FLOAT_READ_ERROR);
  expectTallEnoughToTap(size, label);
}

// The row's spring moves it from script, which `settled` doesn't see, so its place is compared
// across two frames.
const standsStill = (row: Locator): Promise<boolean> =>
  row.evaluate(
    (element) =>
      new Promise<boolean>((resolve) => {
        const left = element.getBoundingClientRect().left;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(element.getBoundingClientRect().left === left)),
        );
      }),
  );

// A tap where a person's finger lands: on the part of the open row still on screen, once it has
// opened. A click on the row's button first scrolls it into view, half of it being off the left
// edge, which a finger never does (PT-288).
export async function tapOpenRow(page: Page, row: Locator): Promise<void> {
  await expect.poll(() => standsStill(row)).toBe(true);
  const box = (await row.locator('xpath=ancestor::*[@data-swipe-row][1]').boundingBox())!;
  await page.touchscreen.tap(box.x + 16, box.y + box.height / 2);
}

export async function openNewTicketIn(page: Page, statusName: string): Promise<void> {
  await page.getByRole('button', { name: `New ticket in ${statusName}` }).click();
  await expect(page.getByRole('dialog', { name: 'New ticket' })).toBeVisible();
}

export async function createTicketInSheet(page: Page, title: string): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'New ticket' });
  await dialog.getByLabel('Ticket title').fill(title);
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
}

export async function pickFromListbox(page: Page, trigger: string, option: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(`^${trigger}`) }).click();
  const listbox = page.getByRole('listbox', { name: trigger });
  await expect(listbox).toBeVisible();
  await listbox.getByRole('option', { name: option, exact: true }).click();
  await expect(listbox).toBeHidden();
}

export const activity = (page: Page) => page.getByRole('region', { name: 'Activity' });

interface TapClicks {
  tapClicks: number[];
}

// The page's clock at each click, from its first load on: an init script (page.addInitScript).
export const recordClicks = () => {
  const clicks: number[] = [];
  Object.assign(window, { tapClicks: clicks } satisfies TapClicks);
  window.addEventListener('click', () => clicks.push(performance.now()), true);
};

export const clearClicks = (page: Page): Promise<void> =>
  page.evaluate(() => {
    (window as unknown as TapClicks).tapClicks.length = 0;
  });

// The page's clock at each click since it loaded or clearClicks.
export const clickTimes = (page: Page): Promise<number[]> =>
  page.evaluate(() => (window as unknown as TapClicks).tapClicks);

// A ••• menu's delete confirm takes no clicks for 500 ms after it appears (CLICK_SHIELD_MS in
// components/FloatingPanel), so a test reads it first, like a person.
export const readMenuConfirm = (page: Page): Promise<void> => page.waitForTimeout(500);

// A phone's action sheet takes no taps on its rows for 500 ms after they appear (lib/clickShield),
// so a test reads them first, like a person. Desktop menus take clicks at once; the wait is harmless.
export const readActionSheet = (page: Page): Promise<void> => page.waitForTimeout(500);

// The phone layout, which has a bottom bar, picks List or Board in •••; the desktop layout has the
// switch beside the search (PT-296).
export async function showView(page: Page, view: 'List' | 'Board'): Promise<void> {
  await expect(page.getByRole('toolbar', { name: 'Filter tickets' })).toBeVisible();
  if ((await page.locator('[data-bottom-bar]').count()) === 0) {
    const views = page.getByRole('group', { name: 'Show tickets as' });
    await views.getByRole('button', { name: view }).click();
    await expect(views.getByRole('button', { name: view })).toHaveAttribute('aria-pressed', 'true');
    return;
  }

  await page.getByRole('button', { name: 'Project options' }).click();
  await readActionSheet(page);
  const sheet = page.getByRole('dialog', { name: 'Project options' });
  await sheet.getByRole('button', { name: `View as ${view.toLowerCase()}` }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-board]')).toHaveCount(view === 'Board' ? 1 : 0);
  // A sheet closed by a tap holds the page's presses for CLICK_SHIELD_MS (useCloseHold), so a
  // double tap's second tap can't land on what it uncovered; a person's next tap comes later.
  await page.waitForTimeout(500);
}

// What moves in script, which settled() can't see, has come to rest when two reads 100 ms apart
// agree.
export async function resting(read: () => Promise<number>): Promise<number> {
  let last = Number.NaN;
  await expect
    .poll(
      async () => {
        const value = await read();
        const still = value === last;
        last = value;

        return still;
      },
      { intervals: [100] },
    )
    .toBe(true);

  return last;
}

const SETTLE_MS = 3_000;

// A box read while it rises, slides or grows in is not where it comes to rest, and it moves with
// its ancestors' animations as well as its own and its children's. Endless ones (spinners) never
// finish and a paused one does not move, so neither is waited for.
export async function settled(locator: Locator): Promise<void> {
  const moving = await locator.evaluate(async (element, limit) => {
    const name = (animation: Animation) =>
      animation instanceof CSSAnimation
        ? `animation "${animation.animationName}"`
        : animation instanceof CSSTransition
          ? `transition of ${animation.transitionProperty}`
          : `script animation "${animation.id}"`;
    const where = (animation: Animation) => {
      const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;

      return target ? [target.tagName.toLowerCase(), ...target.classList].join('.') : 'no element';
    };

    const running = () => {
      const animations = element.getAnimations({ subtree: true });
      for (let node = element.parentElement; node; node = node.parentElement) {
        animations.push(...node.getAnimations());
      }

      return animations.filter(
        (animation) =>
          animation.playState === 'running' &&
          animation.effect?.getComputedTiming().endTime !== Infinity,
      );
    };

    await document.fonts.ready;
    const deadline = performance.now() + limit;
    for (let left = running(); left.length > 0; left = running()) {
      const rest = deadline - performance.now();
      if (rest <= 0) return left.map((animation) => `${name(animation)} on ${where(animation)}`);
      // A cancelled animation rejects: it has stopped, which is all this waits for.
      const ended = Promise.all(left.map((animation) => animation.finished.catch(() => null)));
      await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, rest))]);
    }

    return [];
  }, SETTLE_MS);
  if (moving.length > 0) {
    throw new Error(
      `${locator.toString()} still moves after ${SETTLE_MS} ms: ${moving.join('; ')}`,
    );
  }
}

// A list or card that fades in fills backwards, and reduced motion only shortens that, so a
// screenshot before its first frame shows it hidden.
export async function settledScreenshot(page: Page, path: string): Promise<void> {
  await settled(page.locator('body'));
  await page.screenshot({ path });
}
