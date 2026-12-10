import {
  defaultWorkflow,
  type Workflow,
  type WorkflowArrow,
  type WorkflowDraft,
  type WorkflowStep,
} from '@tracker/shared';
import { at, statuses } from './fixtures';

const T0 = at(2, 9);

export function workflowOf(draft: WorkflowDraft, version = 1): Workflow {
  return {
    version,
    steps: draft.steps.map((step, index) => ({
      ...step,
      projectId: 'p1',
      position: index,
      createdAt: T0,
    })),
    arrows: draft.arrows.map((arrow, index) => ({ ...arrow, projectId: 'p1', position: index })),
  };
}

// One step per status (ids step-s1 … step-s5) with the flow every project had before workflows.
export const defaultGraph = (): Workflow => workflowOf(defaultWorkflow(statuses()));

const step = (id: string, statusId: string, name: string, instructions = ''): WorkflowStep => ({
  id,
  projectId: 'p1',
  statusId,
  name,
  instructions,
  x: 0,
  y: 0,
  position: 0,
  createdAt: T0,
});

const arrow = (
  fromStepId: string,
  action: WorkflowArrow['action'],
  toStepId: string,
  condition = '',
): Omit<WorkflowArrow, 'position'> => ({
  id: `${fromStepId}-${action}-${toStepId}`,
  projectId: 'p1',
  fromStepId,
  toStepId,
  action,
  condition,
});

// In progress holds "Write tests"; Need review holds "Need review" and "Design review", so a submit
// from Write tests has two arrows to choose from.
export const testsFirstGraph = (): Workflow => {
  const steps = [
    step('step-s1', 's1', 'To do'),
    step('step-tests', 's2', 'Write tests', 'Write the failing tests first, then make them pass.'),
    step('step-s3', 's3', 'Need review'),
    step('step-design', 's3', 'Design review', 'Check the screens against the design.'),
    step('step-s4', 's4', 'Reviewed'),
    step('step-s5', 's5', 'Done'),
  ];
  const arrows = [
    arrow('step-s1', 'claim', 'step-tests'),
    arrow('step-tests', 'submit', 'step-s3', 'the tests pass'),
    arrow('step-tests', 'submit', 'step-design', 'When the screens changed'),
    arrow('step-s3', 'approve', 'step-s4'),
    arrow('step-s3', 'request_changes', 'step-s1'),
    arrow('step-design', 'approve', 'step-s4'),
  ];

  return {
    version: 3,
    steps: steps.map((each, index) => ({ ...each, position: index })),
    arrows: arrows.map((each, index) => ({ ...each, position: index })),
  };
};
