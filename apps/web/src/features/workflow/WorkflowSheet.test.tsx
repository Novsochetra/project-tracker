import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@tracker/client';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, sheetTestSetup } from '../../app/test/renderWithApi';
import { playSound } from '../../sound';
import { savedWorkflow, STATUS, startDraft, stepIdOf } from './test/fixtures';
import { fakeWorkflowServer } from './test/workflowServer';
import { STALE_MESSAGE } from './WorkflowNotice';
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
const card = (name: string) => within(sheet()).getByRole('group', { name: `Step ${name}` });
const saveButton = () => within(sheet()).getByRole('button', { name: 'Save' });
const chip = (name: string | RegExp) => within(sheet()).getByRole('button', { name });

async function openSheet(server = fakeWorkflowServer()) {
  const view = renderWithApi(<Harness />, server);
  await within(sheet()).findByRole('group', { name: 'Step To do' });

  return { ...view, server, user: userEvent.setup() };
}

let restore: () => void;

beforeEach(() => {
  restore = sheetTestSetup();
  vi.mocked(playSound).mockClear();
});

afterEach(() => restore());

describe('the workflow canvas', () => {
  it("draws a card per step and the default flow's arrows", async () => {
    await openSheet();
    for (const name of ['To do', 'In progress', 'Need review', 'Reviewed', 'Done']) {
      expect(card(name)).toBeInTheDocument();
    }

    expect(chip('Claim: To do to In progress')).toBeInTheDocument();
    expect(chip('Request changes: Need review to To do')).toBeInTheDocument();
    expect(chip('Submit: Need review, stays here')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it('draws an arrow back to its own step, offered as staying', async () => {
    const { user } = await openSheet();
    await user.click(
      within(sheet()).getByRole('button', { name: 'Draw an arrow from In progress' }),
    );
    await user.click(screen.getByRole('option', { name: 'Stays here' }));

    const editor = screen.getByRole('dialog', { name: 'New arrow' });
    expect(within(editor).getByText('In progress → stays here')).toBeInTheDocument();
    await user.click(within(editor).getByRole('button', { name: 'Claim' }));
    expect(chip('Claim: In progress, stays here')).toBeInTheDocument();
  });

  it("opens an arrow's editor on a click on its line, not when a drag ends over it", async () => {
    await openSheet();
    const line = sheet().querySelector('path[data-canvas-item]')!;
    fireEvent.pointerUp(line, { button: 0 });
    expect(screen.queryByRole('dialog', { name: 'Edit arrow' })).not.toBeInTheDocument();

    fireEvent.click(line);
    expect(screen.getByRole('dialog', { name: 'Edit arrow' })).toBeInTheDocument();
  });

  it('gives focus back to the chip that opened the editor, and to the next card after a delete', async () => {
    const { user } = await openSheet();
    const claim = chip('Claim: To do to In progress');
    claim.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog', { name: 'Edit arrow' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Edit arrow' })).not.toBeInTheDocument();
    expect(claim).toHaveFocus();

    card('In progress').focus();
    await user.keyboard('{Delete}');
    expect(card('Need review')).toHaveFocus();
  });

  it('takes the Undo toast away when the workflow is saved', async () => {
    const { user } = await openSheet();
    await user.click(chip('Claim: To do to In progress'));
    await user.click(screen.getByRole('button', { name: 'Delete arrow' }));
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();

    await user.click(saveButton());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
  });

  it('takes the Undo toast away when the editor is cancelled', async () => {
    const { user } = await openSheet();
    card('Reviewed').focus();
    await user.keyboard('{Delete}');
    expect(await screen.findByRole('button', { name: 'Undo' })).toBeInTheDocument();

    // A desktop's Cancel is a deliberate click, so it closes without asking.
    await user.click(within(sheet()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull());
    expect(screen.queryByRole('dialog', { name: 'Workflow' })).toBeNull();
  });

  it('locks the Done step: no handle, and a note that only you move tickets there', async () => {
    await openSheet();
    expect(within(card('Done')).getByText('Only you move tickets here')).toBeInTheDocument();
    expect(
      within(sheet()).queryByRole('button', { name: 'Draw an arrow from Done' }),
    ).not.toBeInTheDocument();
    expect(
      within(sheet()).getByRole('button', { name: 'Draw an arrow from Reviewed' }),
    ).toBeInTheDocument();
  });

  it('adds a step in the status it is asked for', async () => {
    const { user } = await openSheet();
    await user.click(within(sheet()).getByRole('button', { name: 'Add step' }));
    await user.click(screen.getByRole('option', { name: 'In progress' }));

    expect(card('In progress 2')).toBeInTheDocument();
    expect(within(card('In progress 2')).getByRole('button', { name: 'Status: In progress' }));
    expect(saveButton()).toBeEnabled();
  });

  it('connects two steps and asks for the action and its condition', async () => {
    const { user } = await openSheet();
    await user.click(within(sheet()).getByRole('button', { name: 'Draw an arrow from To do' }));
    const targets = screen.getByRole('listbox', { name: 'Draw an arrow to' });
    expect(within(targets).queryByRole('option', { name: 'Done' })).not.toBeInTheDocument();
    await user.click(within(targets).getByRole('option', { name: 'Need review' }));

    const editor = screen.getByRole('dialog', { name: 'New arrow' });
    expect(within(editor).getByText('To do → Need review')).toBeInTheDocument();
    expect(within(editor).getByRole('button', { name: 'Claim' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.type(within(editor).getByRole('textbox', { name: 'When' }), 'it is small');
    await user.click(within(editor).getByRole('button', { name: 'Submit' }));

    expect(screen.queryByRole('dialog', { name: 'New arrow' })).not.toBeInTheDocument();
    expect(chip('Submit · when it is small: To do to Need review')).toBeInTheDocument();
    expect(playSound).toHaveBeenCalledWith('connect');
  });

  it('edits an arrow from its chip', async () => {
    const { user } = await openSheet();
    await user.click(chip('Claim: To do to In progress'));
    const editor = screen.getByRole('dialog', { name: 'Edit arrow' });
    await user.type(within(editor).getByRole('textbox', { name: 'When' }), 'nobody has it{Enter}');

    expect(chip('Claim · when nobody has it: To do to In progress')).toBeInTheDocument();
  });

  it('deletes an arrow, and Undo brings it back', async () => {
    const { user } = await openSheet();
    await user.click(chip('Claim: To do to In progress'));
    await user.click(screen.getByRole('button', { name: 'Delete arrow' }));

    expect(within(sheet()).queryByRole('button', { name: /^Claim/ })).not.toBeInTheDocument();
    expect(playSound).toHaveBeenCalledWith('disconnect');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(chip('Claim: To do to In progress')).toBeInTheDocument();
  });

  it('deletes a focused arrow or card with the Delete key', async () => {
    const { user } = await openSheet();
    chip('Approve: Need review to Reviewed').focus();
    await user.keyboard('{Delete}');
    expect(within(sheet()).queryByRole('button', { name: /^Approve/ })).not.toBeInTheDocument();

    card('Reviewed').focus();
    await user.keyboard('{Delete}');
    expect(within(sheet()).queryByRole('group', { name: 'Step Reviewed' })).toBeNull();
    expect(await screen.findByText('Reviewed deleted')).toBeInTheDocument();
  });

  it('shows a problem on the card it concerns and keeps Save off', async () => {
    const { user } = await openSheet();
    await user.clear(within(card('In progress')).getByRole('textbox', { name: 'Step name' }));

    const named = within(sheet()).getByRole('group', { name: 'Step Unnamed step' });
    expect(within(named).getByRole('alert')).toHaveTextContent('Give every step a name.');
    expect(saveButton()).toBeDisabled();
  });

  it('shows a problem on the arrow it concerns', async () => {
    const draft = startDraft();
    draft.arrows.push({
      id: 'into-done',
      fromStepId: stepIdOf(STATUS.reviewed),
      toStepId: stepIdOf(STATUS.done),
      action: 'approve',
      condition: '',
    });
    await openSheet(fakeWorkflowServer(savedWorkflow(draft)));

    const spot = chip('Approve: Reviewed to Done').parentElement!;
    expect(within(spot).getByRole('alert')).toHaveTextContent(
      'No arrow can lead into Done: only a person moves a ticket to Done.',
    );
  });

  it('saves the draft with the version it opened and closes', async () => {
    const { server, user } = await openSheet();
    const name = within(card('In progress')).getByRole('textbox', { name: 'Step name' });
    await user.clear(name);
    await user.type(name, 'Write the code');
    await user.click(saveButton());

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Workflow' })).toBeNull());
    const [key, input] = server.saveWorkflow.mock.calls[0]!;
    expect(key).toBe('MOB');
    expect(input.version).toBe(3);
    expect(input.steps.map((step) => step.name)).toContain('Write the code');
    expect(playSound).toHaveBeenCalledWith('sent');
  });

  it('says when the workflow changed since it opened, and reloads it', async () => {
    const { server, user } = await openSheet();
    server.saveWorkflow.mockRejectedValueOnce(
      new ApiError(409, 'stale', 'This workflow was changed by someone else.'),
    );
    const name = within(card('Reviewed')).getByRole('textbox', { name: 'Step name' });
    await user.type(name, '!');
    await user.click(saveButton());

    expect(await within(sheet()).findByText(STALE_MESSAGE)).toBeInTheDocument();
    const theirs = startDraft();
    theirs.steps[0] = { ...theirs.steps[0]!, name: 'Triage' };
    server.replace(savedWorkflow(theirs, 4));
    await user.click(within(sheet()).getByRole('button', { name: 'Reload' }));

    expect(await within(sheet()).findByRole('group', { name: 'Step Triage' })).toBeInTheDocument();
    expect(within(sheet()).queryByText(STALE_MESSAGE)).not.toBeInTheDocument();
    expect(within(sheet()).queryByRole('group', { name: 'Step Reviewed!' })).toBeNull();
    expect(saveButton()).toBeDisabled();
  });
});
