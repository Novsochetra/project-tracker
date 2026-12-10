import type { Locator, Page } from '@playwright/test';
import { expect, isPhone, test } from './fixtures';
import { readActionSheet, resting, seedProject, settledScreenshot, ticketRow } from './helpers';

const SHOTS = process.env.E2E_SHOTS_DIR;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS) await settledScreenshot(page, `${SHOTS}/${test.info().project.name}-${name}.png`);
}

async function openWorkflow(page: Page, phone: boolean): Promise<Locator> {
  await page.getByRole('button', { name: 'Project options' }).first().click();
  if (phone) await readActionSheet(page);
  await page.getByRole('button', { name: 'Workflow', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Workflow' });
  await expect(sheet).toBeVisible();

  return sheet;
}

// Drags from a card's output handle to the middle of another card, as a mouse does.
async function connect(page: Page, from: Locator, to: Locator): Promise<void> {
  const handle = (await from.boundingBox())!;
  const target = (await to.boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.x + 20, target.y + target.height / 2, { steps: 12 });
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 6 });
  await page.mouse.up();
}

test.describe('workflow', () => {
  test('a phone edits the workflow as a list: a next step is added and saved', async ({
    page,
    api,
  }, info) => {
    test.skip(!isPhone(info.project.name), 'The list editor is the phone layout.');
    await seedProject(api, 'Mobile app', 'MOB', [{ title: 'Crash on rotate' }]);
    await page.goto('/p/MOB');
    await expect(ticketRow(page, 'MOB-1')).toBeVisible();

    const sheet = await openWorkflow(page, true);
    await expect(sheet.getByRole('button', { name: /^To do/ })).toBeVisible();
    await shot(page, 'workflow-list');

    await sheet.getByRole('button', { name: /^Need review/ }).click();
    await expect(sheet.getByRole('button', { name: 'Steps' })).toBeVisible();
    await expect(sheet.getByText('Approve → Reviewed')).toBeVisible();
    await sheet.getByRole('button', { name: 'Add next step' }).click();
    await readActionSheet(page);
    await page.getByRole('button', { name: 'Request changes' }).click();
    await readActionSheet(page);
    await page.getByRole('button', { name: 'In progress', exact: true }).click();
    const when = sheet.getByRole('textbox', { name: 'When to Request changes → In progress' });
    await when.fill('only a small fix is needed');
    await shot(page, 'workflow-step');

    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    const saved = await api.getWorkflow('MOB');
    const inProgress = saved.steps.find((step) => step.name === 'In progress')!;
    expect(saved.arrows).toContainEqual(
      expect.objectContaining({
        action: 'request_changes',
        toStepId: inProgress.id,
        condition: 'only a small fix is needed',
      }),
    );
  });

  test('a desktop draws on the canvas: a step is added and connected, and the save stays', async ({
    page,
    api,
  }, info) => {
    test.skip(isPhone(info.project.name), 'The canvas is the desktop layout.');
    await seedProject(api, 'Mobile app', 'MOB', [{ title: 'Crash on rotate' }]);
    await page.goto('/p/MOB');
    await expect(ticketRow(page, 'MOB-1')).toBeVisible();

    const sheet = await openWorkflow(page, false);
    const first = sheet.getByRole('group', { name: 'Step To do' });
    await resting(async () => (await first.boundingBox())?.x ?? Number.NaN);
    await shot(page, 'workflow-open-default');
    await sheet.getByRole('button', { name: 'Add step' }).click();
    await page
      .getByRole('listbox', { name: 'Status of the new step' })
      .getByRole('option', { name: 'In progress' })
      .click();
    const name = sheet.getByRole('textbox', { name: 'Step name' }).last();
    await expect(name).toBeFocused();
    // The new card is off to the right: the canvas pans to it rather than scrolling.
    const canvas = sheet.getByRole('group', { name: 'Workflow canvas' });
    await expect(name).toBeInViewport();
    expect(await canvas.evaluate((element) => element.scrollLeft + element.scrollTop)).toBe(0);
    await name.fill('Write tests');
    await sheet.getByRole('button', { name: 'Fit' }).click();

    // Fit springs the canvas into place; a drag begun while it moves lands somewhere else.
    const card = sheet.getByRole('group', { name: 'Step Write tests' });
    await resting(async () => (await card.boundingBox())?.x ?? Number.NaN);
    const review = sheet.getByRole('group', { name: 'Step Need review' });
    await connect(
      page,
      card.getByRole('button', { name: 'Draw an arrow from Write tests' }),
      review,
    );
    const editor = sheet.getByRole('dialog', { name: 'New arrow' });
    await editor.getByRole('textbox', { name: 'When' }).fill('the tests pass');
    await editor.getByRole('button', { name: 'Submit' }).click();
    await expect(
      sheet.getByRole('button', { name: /^Submit · when the tests pass/ }),
    ).toBeVisible();
    await shot(page, 'workflow-canvas');

    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    await page.reload();
    const again = await openWorkflow(page, false);
    const opened = again.getByRole('group', { name: 'Step To do' });
    await expect(opened).toBeVisible();
    await resting(async () => (await opened.boundingBox())?.x ?? Number.NaN);
    await shot(page, 'workflow-open-six');
    await again.getByRole('button', { name: 'Fit' }).click();
    await resting(async () => (await opened.boundingBox())?.x ?? Number.NaN);
    await expect(again.getByRole('group', { name: 'Step Write tests' })).toBeInViewport();
    await expect(
      again.getByRole('button', { name: /^Submit · when the tests pass/ }),
    ).toBeInViewport();
    await shot(page, 'workflow-fit-six');
  });
});
