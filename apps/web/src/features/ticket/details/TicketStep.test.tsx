import { screen } from '@testing-library/react';
import type { Workflow, WorkflowStep } from '@tracker/shared';
import { describe, expect, it, vi } from 'vitest';
import { listItem, makeTicketDetail, project, STATUS } from '../../../api/test/fixtures';
import { renderWithApi } from '../../../app/test/renderWithApi';
import { TicketStep } from './TicketStep';

const step = (id: string, statusId: string, name: string, position: number): WorkflowStep => ({
  id,
  projectId: project.id,
  statusId,
  name,
  instructions: '',
  x: 0,
  y: 0,
  position,
  createdAt: 1,
});

const workflow = (steps: WorkflowStep[]): Workflow => ({ version: 1, steps, arrows: [] });

const twoInProgress = workflow([
  step('todo', STATUS.todo, 'To do', 0),
  step('tests', STATUS.progress, 'Write tests', 1),
  step('code', STATUS.progress, 'Write the code', 2),
]);

function renderStep(steps: Workflow, statusId: string, stepId: string | null) {
  const item = { ...listItem(1, statusId, 0), stepId };
  const getWorkflow = vi.fn(() => Promise.resolve(steps));
  renderWithApi(<TicketStep detail={makeTicketDetail(item)} variant="row" />, { getWorkflow });

  return getWorkflow;
}

describe('the ticket step line', () => {
  it('names the step the ticket is at when its status has more than one', async () => {
    const getWorkflow = renderStep(twoInProgress, STATUS.progress, 'code');

    expect(await screen.findByText('Write the code')).toBeInTheDocument();
    expect(screen.getByText('Step')).toBeInTheDocument();
    expect(getWorkflow).toHaveBeenCalledWith(project.key);
  });

  it('shows nothing when the status has one step', async () => {
    const getWorkflow = renderStep(twoInProgress, STATUS.todo, 'todo');

    await vi.waitFor(() => expect(getWorkflow).toHaveBeenCalled());
    expect(screen.queryByText('Step')).not.toBeInTheDocument();
  });
});
