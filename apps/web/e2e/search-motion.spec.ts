import type { Locator, Page } from '@playwright/test';
import { expect, isPhone, test } from './fixtures';
import { seedProject, settled } from './helpers';

// Created oldest first, so Recent lists them from the last up: MOB-6 on top, MOB-1 at the bottom.
// "search" keeps MOB-5 and MOB-2, which move up one slot and three.
const TICKETS = [
  'Crash on login',
  'Search bar',
  'Sync fails',
  'Dark mode',
  'Search results',
  'Offline banner',
].map((title) => ({ title }));

interface Sample {
  // The frame's time on the document timeline, in ms: the clock animations follow. A callback's
  // own performance.now() can run late in a slow frame and make a step look faster than it is.
  t: number;
  top: number | null;
  opacity: number;
  // Whether what shows is the copy fading out where the row was, not the row.
  fromCopy: boolean;
  // How many edits the field had taken by this frame, and where the row showed at the last one,
  // read as the edit came in, before the app saw it.
  typed: number;
  topAtEdit: number | null;
  card: number | null;
  ghosts: number;
  // Whether its copy, if it has one, draws over everything rather than inside the card.
  copyOnTop: boolean | null;
}

type Samples = Record<string, Sample[]>;

declare global {
  interface Window {
    flipSamples?: Samples;
  }
}

// Every animation frame for `ms`, what a person sees of each ticket: its row while the row is in
// its scroller's sight, else the copy fading out where it was. Its top, its opacity (none when
// neither shows), the card's height and how many copies there are.
async function sample(page: Page, keys: string[], ms: number): Promise<() => Promise<Samples>> {
  await page.evaluate(
    ({ keys, ms }) => {
      const samples: Samples = Object.fromEntries(keys.map((key) => [key, []]));
      const named = (key: string, element: Element) =>
        new RegExp(`^\\s*${key}(?!\\d)`).test(element.textContent ?? '');
      const scrollerOf = (element: Element) => {
        let node = element.parentElement;
        while (node && !/auto|scroll/.test(getComputedStyle(node).overflowY)) {
          node = node.parentElement;
        }

        return node;
      };

      const inSight = (element: Element | undefined) => {
        if (!element) return false;

        const box = element.getBoundingClientRect();
        const view = scrollerOf(element)?.getBoundingClientRect();

        return !view || (box.bottom > view.top && box.top < view.bottom);
      };

      const faceOf = (key: string) => {
        const row = [...document.querySelectorAll('[data-flip]:not([data-flip-box])')].find(
          (element) => named(key, element),
        );

        return row && (row.closest('button') ?? row.querySelector('button') ?? row);
      };

      let typed = 0;
      const atEdit = new Map<string, number>();
      const onInput = () => {
        typed += 1;
        for (const key of keys) {
          const face = faceOf(key);
          if (face) atEdit.set(key, face.getBoundingClientRect().top);
          else atEdit.delete(key);
        }
      };

      window.addEventListener('input', onInput, true);

      const read = () => {
        const card = document.querySelector('[data-flip-box]');
        const ghosts = [...document.querySelectorAll('[data-flip-ghost]')];
        for (const key of keys) {
          const face = faceOf(key);
          const row = face?.closest('[data-flip]') ?? undefined;
          const ghost = ghosts.find((element) => named(key, element));
          const shown = inSight(face) ? row : inSight(ghost) ? ghost : undefined;
          samples[key]!.push({
            t: Number(document.timeline.currentTime ?? performance.now()),
            top: shown ? (shown === row ? face! : shown).getBoundingClientRect().top : null,
            opacity: shown ? Number(getComputedStyle(shown).opacity) : 0,
            fromCopy: shown !== undefined && shown === ghost,
            typed,
            topAtEdit: atEdit.get(key) ?? null,
            card: card ? card.getBoundingClientRect().height : null,
            ghosts: ghosts.length,
            copyOnTop: ghost
              ? !ghost.closest('[data-flip-box]') && getComputedStyle(ghost).zIndex !== 'auto'
              : null,
          });
        }
      };

      // At least `ms`, and on until the motion has ended: a slow machine takes longer to get
      // through it.
      const moving = () =>
        document
          .getAnimations()
          .some(
            (animation) => animation.id.startsWith('flip-') && animation.playState === 'running',
          );
      const start = performance.now();
      const tick = () => {
        read();
        const elapsed = performance.now() - start;
        if (elapsed < ms || (moving() && elapsed < ms + 5000)) requestAnimationFrame(tick);
        else {
          window.removeEventListener('input', onInput, true);
          window.flipSamples = samples;
        }
      };

      delete window.flipSamples;
      requestAnimationFrame(tick);
    },
    { keys, ms },
  );

  return async () => {
    await page.waitForFunction(() => window.flipSamples !== undefined);

    const samples = await page.evaluate(() => window.flipSamples!);
    // In the report, so a failure on CI can be read frame by frame.
    await test.info().attach('flip-samples.json', {
      body: JSON.stringify(samples),
      contentType: 'application/json',
    });

    return samples;
  };
}

interface Point {
  t: number;
  top: number;
}

const points = (samples: Sample[]): Point[] =>
  samples.flatMap(({ t, top }) => (top === null ? [] : [{ t, top }]));

const tops = (samples: Sample[]) => points(samples).map((point) => point.top);

// What the motion can cover in a frame, read by time rather than by frames: a slow machine (CI's
// WebKit) draws fewer frames, each further along. The ease-out curve starts at 1 / 0.22 times its
// average speed; these allow a little more than that, and at least what a 60 Hz frame may show.
const FRAME_MS = 1000 / 60;
const fastest = (distance: number, duration: number) => (distance / duration) * 5;

// It glides: it starts where it was, shows in places between in at least two frames some time
// apart (a jump shows none; CI's WebKit may draw only a few of the glide's frames), never turns
// back, and rests where it belongs.
function expectGlide(samples: Sample[], from: number, to: number): void {
  const seen = points(samples);
  const distance = Math.abs(from - to);
  const toward = Math.sign(to - from);
  expect(Math.abs(seen[0]!.top - from)).toBeLessThan(distance / 2);
  expect(seen.at(-1)!.top).toBeCloseTo(to, 0);
  for (let i = 1; i < seen.length; i++) {
    expect((seen[i]!.top - seen[i - 1]!.top) * toward).toBeGreaterThan(-0.5);
  }

  const between = seen.filter(({ top }) => Math.abs(top - from) > 2 && Math.abs(top - to) > 2);
  expect(between.length).toBeGreaterThanOrEqual(2);
  expect(between.at(-1)!.t - between[0]!.t).toBeGreaterThanOrEqual(30);
}

// No frame jumps further than its glide could have moved it since the last frame. The glide's
// length is the ground it covered, unless the test knows it set out to cover more (it turned
// back early).
function expectNoJump(samples: Sample[], glide = 0): void {
  const seen = points(samples);
  const all = seen.map((point) => point.top);
  const speed = fastest(Math.max(glide, Math.max(...all) - Math.min(...all)), 300);
  for (let i = 1; i < seen.length; i++) {
    const elapsed = Math.max(seen[i]!.t - seen[i - 1]!.t, FRAME_MS);
    expect(Math.abs(seen[i]!.top - seen[i - 1]!.top)).toBeLessThan(speed * elapsed + 2);
  }
}

// It never blinks: no frame hides it or pops it back.
function expectSteady(samples: Sample[]): void {
  for (const one of samples) expect(one.opacity).toBeGreaterThan(0.99);
}

// No frame brightens it more than a 200 ms fade could have since the last frame.
function expectNoPop(samples: Sample[]): void {
  const rate = fastest(1, 200);
  for (let i = 1; i < samples.length; i++) {
    const elapsed = Math.max(samples[i]!.t - samples[i - 1]!.t, FRAME_MS);
    expect(samples[i]!.opacity - samples[i - 1]!.opacity).toBeLessThan(rate * elapsed + 0.05);
  }
}

const topOf = async (locator: Locator) => (await locator.boundingBox())!.y;

async function openPhoneSearch(page: Page) {
  await page.goto('/p/MOB');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const layer = page.getByRole('dialog', { name: 'Search tickets' });
  await expect(layer.getByRole('list', { name: 'Recent' }).getByRole('button')).toHaveCount(6);
  await settled(layer);

  return { layer, field: layer.getByRole('searchbox', { name: 'Search tickets' }) };
}

const row = (layer: Locator, key: string) =>
  layer.getByRole('button', { name: new RegExp(`^${key}(?!\\d)`) });

// PT-301: the phone's search results swapped at once as you typed. Now the rows that stay glide to
// their new places, the card shrinks and grows with them, new rows fade in and gone ones fade out
// where they were, and a keystroke in the middle of that picks up from what shows.
test.describe('search results move instead of jumping', () => {
  test.beforeEach(async ({ api }) => {
    await seedProject(api, 'Mobile app', 'MOB', TICKETS);
  });

  test('phone: kept rows glide up, the card shrinks, gone rows fade out', async ({
    page,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'The search layer is the phone’s');
    const { layer, field } = await openPhoneSearch(page);
    const card = layer.locator('[data-flip-box]');
    const twoFrom = await topOf(row(layer, 'MOB-2'));
    const fiveFrom = await topOf(row(layer, 'MOB-5'));
    const cardFrom = (await card.boundingBox())!.height;

    const samples = await sample(page, ['MOB-2', 'MOB-5', 'MOB-6'], 600);
    await field.fill('search');
    const seen = await samples();

    await expect(layer.getByRole('list', { name: 'Tickets' }).getByRole('button')).toHaveCount(2);
    await settled(layer);
    expectGlide(seen['MOB-2']!, twoFrom, await topOf(row(layer, 'MOB-2')));
    expectGlide(seen['MOB-5']!, fiveFrom, await topOf(row(layer, 'MOB-5')));
    expectSteady(seen['MOB-2']!);
    expectSteady(seen['MOB-5']!);

    const heights = seen['MOB-2']!.map((one) => one.card!);
    const cardTo = (await card.boundingBox())!.height;
    expect(cardTo).toBeLessThan(cardFrom / 2);
    expect(
      heights.filter((height) => height < cardFrom - 2 && height > cardTo + 2).length,
    ).toBeGreaterThan(4);
    for (let i = 1; i < heights.length; i++)
      expect(heights[i]!).toBeLessThanOrEqual(heights[i - 1]! + 0.5);

    // MOB-6 fades out where it was instead of vanishing, and its copy goes once it has.
    expect(seen['MOB-6']!.some((one) => one.fromCopy && one.opacity > 0.05)).toBe(true);
    expectNoPop(seen['MOB-6']!);
    expect(Math.max(...seen['MOB-6']!.map((one) => one.ghosts))).toBeGreaterThanOrEqual(4);
    await expect(layer.locator('[data-flip-ghost]')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('search-motion-settled.png') });
  });

  test('phone: typing back mid-motion turns the rows round from where they show', async ({
    page,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'The search layer is the phone’s');
    const { layer, field } = await openPhoneSearch(page);
    const twoHome = await topOf(row(layer, 'MOB-2'));
    // "search" sends it up three rows, from fifth to second.
    const glide = 3 * (await row(layer, 'MOB-2').boundingBox())!.height;

    const samples = await sample(page, ['MOB-2', 'MOB-6'], 900);
    await field.fill('search');
    // Back as soon as the row is on its way, so most of the glide is still ahead of it: a row
    // that restarted from where it rests instead of where it shows would jump most of the way.
    await page.waitForFunction((home) => {
      const face = [...document.querySelectorAll('[data-flip] button')].find((button) =>
        /^\s*MOB-2(?!\d)/.test(button.textContent ?? ''),
      );

      return face !== undefined && home - face.getBoundingClientRect().top > 5;
    }, twoHome);
    await field.fill('');
    const seen = await samples();

    await expect(layer.getByRole('list', { name: 'Recent' }).getByRole('button')).toHaveCount(6);
    await settled(layer);
    expect(await topOf(row(layer, 'MOB-2'))).toBeCloseTo(twoHome, 0);
    expectSteady(seen['MOB-2']!);
    // The row turns round near where it showed when the second edit came, rather than first
    // going on to where the first edit sent it (restarting from where it rests, not where it
    // shows, which jumps it most of the way). WebKit may draw a frame of the first glide before
    // the app takes the edit, so a little further is allowed; after its one turn it only heads
    // home.
    const after = points(seen['MOB-2']!.filter((one) => one.typed >= 2));
    const turn = seen['MOB-2']!.find((one) => one.typed >= 2)!.topAtEdit!;
    const lowest = after.reduce(
      (low, point, index) => (point.top < after[low]!.top ? index : low),
      0,
    );
    expect(after[lowest]!.top).toBeGreaterThan(turn - glide * 0.3);
    for (let i = lowest + 1; i < after.length; i++) {
      expect(after[i]!.top).toBeGreaterThan(after[i - 1]!.top - 0.5);
    }

    expectNoJump(seen['MOB-2']!, glide);

    // MOB-6 comes back, from its copy while that still shows, and never pops in.
    expectNoPop(seen['MOB-6']!);
    await expect(layer.locator('[data-flip-ghost]')).toHaveCount(0);
  });

  test('phone: no matches shrinks the card away, and the rows come back', async ({
    page,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'The search layer is the phone’s');
    const { layer, field } = await openPhoneSearch(page);

    await field.fill('zzz');
    await expect(layer.getByText('No matches for “zzz”')).toBeVisible();
    await settled(layer);
    expect((await layer.locator('[data-flip-box]').boundingBox())!.height).toBe(0);
    await expect(layer.getByRole('list')).toHaveCount(0);

    const samples = await sample(page, ['MOB-6'], 500);
    await field.fill('');
    const seen = await samples();
    await settled(layer);
    expectNoPop(seen['MOB-6']!);
    // It fades in: the first frame it shows in, it shows faint.
    const back = seen['MOB-6']!.filter((one) => one.top !== null && !one.fromCopy);
    expect(back[0]!.opacity).toBeLessThan(0.95);
    await expect(layer.getByRole('list', { name: 'Recent' }).getByRole('button')).toHaveCount(6);
  });

  test('phone, reduced motion: rows fade instead of sliding, gone ones where they were', async ({
    page,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'The search layer is the phone’s');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { layer, field } = await openPhoneSearch(page);
    const twoFrom = await topOf(row(layer, 'MOB-2'));

    const samples = await sample(page, ['MOB-2', 'MOB-6'], 500);
    await field.fill('search');
    const seen = await samples();
    await settled(layer);
    const twoTo = await topOf(row(layer, 'MOB-2'));

    // MOB-2 is never drawn between its places: it fades in where it lands.
    for (const top of tops(seen['MOB-2']!)) {
      expect(Math.min(Math.abs(top - twoFrom), Math.abs(top - twoTo))).toBeLessThan(0.5);
    }

    const landing = seen['MOB-2']!.filter(
      (one) => one.top !== null && Math.abs(one.top - twoTo) < 0.5,
    );
    expect(landing[0]!.opacity).toBeLessThan(0.95);
    expectNoPop(seen['MOB-2']!);

    // MOB-6 fades out where it was, its copy over everything, so no row or card edge hides it.
    const going = seen['MOB-6']!.filter((one) => one.copyOnTop !== null);
    expect(going.some((one) => one.fromCopy && one.opacity > 0.05)).toBe(true);
    expect(going.every((one) => one.copyOnTop)).toBe(true);
    expectNoPop(seen['MOB-6']!);
  });

  test('desktop: the palette’s kept options glide as results arrive', async ({ page }, info) => {
    test.skip(isPhone(info.project.name), 'The palette opens with the keyboard on desktops');
    await page.goto('/p/MOB');
    await expect(page.getByRole('button', { name: 'Search' })).toContainText(/⌘K|Ctrl K/);
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Search' });
    const option = (key: string) =>
      palette.getByRole('option', { name: new RegExp(`^${key}(?!\\d)`) });
    await expect(option('MOB-2')).toBeVisible();
    await settled(palette);
    const twoFrom = await topOf(option('MOB-2'));

    const samples = await sample(page, ['MOB-2'], 900);
    await palette.getByRole('combobox').fill('search');
    await expect(palette.getByRole('group', { name: 'Tickets' }).getByRole('option')).toHaveCount(
      2,
    );
    const seen = await samples();
    await settled(palette);

    const twoTo = await topOf(option('MOB-2'));
    expect(twoTo).not.toBeCloseTo(twoFrom, 0);
    const between = points(seen['MOB-2']!).filter(
      ({ top }) => Math.abs(top - twoFrom) > 2 && Math.abs(top - twoTo) > 2,
    );
    expect(between.length).toBeGreaterThanOrEqual(2);
    expect(between.at(-1)!.t - between[0]!.t).toBeGreaterThanOrEqual(30);
    expectNoPop(seen['MOB-2']!);
    await expect(palette.locator('[data-flip-ghost]')).toHaveCount(0);
  });

  test('desktop: typing after the arrows scrolled the palette moves its options without a jump', async ({
    page,
    api,
  }, info) => {
    test.skip(isPhone(info.project.name), 'The palette opens with the keyboard on desktops');
    await seedProject(
      api,
      'Website',
      'WEB',
      Array.from({ length: 16 }, (_, i) => ({ title: `Search item ${i + 1}` })),
    );
    await page.goto('/p/WEB');
    await expect(page.getByRole('button', { name: 'Search' })).toContainText(/⌘K|Ctrl K/);
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: 'Search' });
    const scroller = palette.locator('[role="listbox"]').locator('xpath=..');
    const field = palette.getByRole('combobox');
    const tickets = palette.getByRole('group', { name: 'Tickets' }).getByRole('option');
    await field.fill('item');
    await expect(tickets).toHaveCount(16);
    // Part way down, so some options show both before and after typing takes the highlight, and
    // the list, back to the top.
    for (let i = 0; i < 30; i++) {
      if ((await scroller.evaluate((element) => element.scrollTop)) >= 120) break;
      await page.keyboard.press('ArrowDown');
    }

    await settled(palette);
    expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThanOrEqual(120);

    const keys = Array.from({ length: 16 }, (_, i) => `WEB-${i + 1}`);
    const samples = await sample(page, keys, 1200);
    await field.fill('item s');
    const seen = await samples();
    await expect(tickets).toHaveCount(16);
    await settled(palette);

    // What shows before and after the list scrolls back moves there frame by frame, never by a
    // jump the size of the scroll.
    const both = keys.filter(
      (key) => seen[key]![0]!.top !== null && seen[key]!.at(-1)!.top !== null,
    );
    expect(both.length).toBeGreaterThan(0);
    for (const key of both) expectNoJump(seen[key]!);
  });
});
