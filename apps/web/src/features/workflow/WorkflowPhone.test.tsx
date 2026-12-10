import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, sheetTestSetup } from '../../app/test/renderWithApi';
import { readActionSheet } from '../../overlays/testing';
import { playSound } from '../../sound';
import { STATUS, stepIdOf } from './test/fixtures';
import { fakeWorkflowServer } from './test/workflowServer';
import { WorkflowSheet } from './WorkflowSheet';

vi.mock(import('../../sound'), async (importOriginal) => ({
  ...(await importOriginal()),
  playSound: vi.fn(),
}));

function Harness() {
  const [open, setOpen] = useState(true);

  return <WorkflowSheet open={open} onClose={() => setOpen(false)} projectKey="MOB" />;
}

const sheet = () => screen.getByRole('dialog', { name: 'Workflow' });
const row = (name: string) => within(sheet()).getByRole('button', { name: new RegExp(`^${name}`) });

async function openSheet() {
  const server = fakeWorkflowServer();
  renderWithApi(<Harness />, server);
  await within(sheet()).findByRole('button', { name: /^Need review/ });

  return { server, user: userEvent.setup() };
}

async function pick(user: ReturnType<typeof userEvent.setup>, sheetName: string, choice: string) {
  const actions = await screen.findByRole('dialog', { name: sheetName });
  await readActionSheet();
  await user.click(within(actions).getByRole('button', { name: choice }));
}

let restore: () => void;

beforeEach(() => {
  restore = sheetTestSetup(true);
  vi.mocked(playSound).mockClear();
});

afterEach(() => restore());

describe('the phone workflow list', () => {
  it('lists the steps in status order', async () => {
    await openSheet();
    const names = ['To do', 'In progress', 'Need review', 'Reviewed', 'Done'];
    for (const name of names) expect(row(name)).toBeInTheDocument();
  });

  it('opens a step with its name, status, instructions and next moves', async () => {
    const { user } = await openSheet();
    await user.click(row('Need review'));

    expect(within(sheet()).getByRole('textbox', { name: 'Name' })).toHaveValue('Need review');
    expect(within(sheet()).getByRole('textbox', { name: 'Instructions' })).toBeInTheDocument();
    const next = within(sheet()).getByRole('region', { name: 'Next' });
    expect(within(next).getByText('Submit → stays here')).toBeInTheDocument();
    expect(within(next).getByText('Approve → Reviewed')).toBeInTheDocument();
    expect(within(next).getByText('Request changes → To do')).toBeInTheDocument();
  });

  it('adds a next step: the action, then where it leads, then saves it', async () => {
    const { server, user } = await openSheet();
    await user.click(row('Need review'));
    await user.click(within(sheet()).getByRole('button', { name: 'Add next step' }));
    await pick(user, 'Add next step', 'Request changes');
    await pick(user, 'Next step', 'In progress');

    const next = within(sheet()).getByRole('region', { name: 'Next' });
    expect(within(next).getByText('Request changes → In progress')).toBeInTheDocument();
    expect(playSound).toHaveBeenCalledWith('connect');
    await user.type(
      within(next).getByRole('textbox', { name: 'When to Request changes → In progress' }),
      'a small fix',
    );

    await user.click(within(sheet()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(server.saveWorkflow).toHaveBeenCalled());
    const [, input] = server.saveWorkflow.mock.calls[0]!;
    expect(input.arrows).toContainEqual(
      expect.objectContaining({
        fromStepId: stepIdOf(STATUS.review),
        toStepId: stepIdOf(STATUS.progress),
        action: 'request_changes',
        condition: 'a small fix',
      }),
    );
  });

  it('shows no next moves on the Done step, only that you move tickets there', async () => {
    const { user } = await openSheet();
    await user.click(row('Done'));

    expect(within(sheet()).getByText('Only you move tickets here')).toBeInTheDocument();
    expect(within(sheet()).queryByRole('button', { name: 'Add next step' })).toBeNull();
  });

  it('goes back to the list of steps', async () => {
    const { user } = await openSheet();
    await user.click(row('Reviewed'));
    await user.click(within(sheet()).getByRole('button', { name: 'Steps' }));

    expect(await within(sheet()).findByRole('button', { name: 'Add step' })).toBeInTheDocument();
  });
});
