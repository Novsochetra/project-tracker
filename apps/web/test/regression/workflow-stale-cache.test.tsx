import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { queryKeys } from '../../src/api';
import { makeBoard } from '../../src/api/test/fixtures';
import { setupApi } from '../../src/api/test/render';
import { sheetTestSetup } from '../../src/app/test/renderWithApi';
import { ToastProvider } from '../../src/components';
import { savedWorkflow, startDraft } from '../../src/features/workflow/test/fixtures';
import { fakeWorkflowServer } from '../../src/features/workflow/test/workflowServer';
import { WorkflowSheet } from '../../src/features/workflow/WorkflowSheet';

// The editor started its draft from whatever workflow the cache held, a version behind when
// another save had landed since it was read: every save from it was refused as stale. It now
// starts from a read made as it opens, and keeps that start when the workflow is read again.

const sheet = () => screen.getByRole('dialog', { name: 'Workflow' });
const card = (name: string) => within(sheet()).getByRole('group', { name: `Step ${name}` });

function renamed(version: number, name: string) {
  const draft = startDraft();
  draft.steps[0] = { ...draft.steps[0]!, name };

  return savedWorkflow(draft, version);
}

async function openOverCache(server: ReturnType<typeof fakeWorkflowServer>) {
  const api = setupApi(server);
  api.queryClient.setQueryData(queryKeys.board('MOB'), makeBoard());
  api.queryClient.setQueryData(queryKeys.workflow('MOB'), savedWorkflow(startDraft(), 3));
  const Wrapper = api.wrapper;
  render(
    <Wrapper>
      <ToastProvider>
        <WorkflowSheet open onClose={() => undefined} projectKey="MOB" />
      </ToastProvider>
    </Wrapper>,
  );
  await within(sheet()).findByRole('group', { name: 'Step Triage' });

  return { ...api, user: userEvent.setup() };
}

let restore: () => void;

beforeEach(() => {
  restore = sheetTestSetup();
});

afterEach(() => restore());

describe('the workflow editor over a cached workflow', () => {
  it('starts from the version the server has now, and saves over that one', async () => {
    const server = fakeWorkflowServer(renamed(4, 'Triage'));
    const { user } = await openOverCache(server);
    await user.type(within(card('Reviewed')).getByRole('textbox', { name: 'Step name' }), '!');
    await user.click(within(sheet()).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(server.saveWorkflow).toHaveBeenCalledTimes(1));
    expect(server.saveWorkflow.mock.calls[0]![1].version).toBe(4);
  });

  it('keeps the draft and its version when the workflow is read again while editing', async () => {
    const server = fakeWorkflowServer(renamed(4, 'Triage'));
    const { user, queryClient } = await openOverCache(server);
    await user.type(within(card('Reviewed')).getByRole('textbox', { name: 'Step name' }), '!');

    server.replace(renamed(5, 'Inbox'));
    await queryClient.refetchQueries({ queryKey: queryKeys.workflow('MOB') });
    expect(server.getWorkflow).toHaveBeenCalledTimes(2);
    expect(card('Triage')).toBeInTheDocument();
    expect(card('Reviewed!')).toBeInTheDocument();

    await user.click(within(sheet()).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(server.saveWorkflow).toHaveBeenCalledTimes(1));
    expect(server.saveWorkflow.mock.calls[0]![1].version).toBe(4);
  });
});
