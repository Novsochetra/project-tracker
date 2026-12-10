import { DEFAULT_STATUSES, type Status, type StatusCategory } from '../src/domain/status';
import type { WorkflowAction, WorkflowArrow, WorkflowStep } from '../src/domain/workflow';

export const status = (id: string, category: StatusCategory, position: number): Status => ({
  id,
  projectId: 'p1',
  name: id,
  category,
  color: '#8E8E99',
  position,
  createdAt: 0,
});

// The five defaults, with their categories as ids.
export const STATUSES: Status[] = DEFAULT_STATUSES.map((template, position) => ({
  ...template,
  id: template.category,
  projectId: 'p1',
  position,
  createdAt: 0,
}));

export const step = (id: string, statusId: string, position: number, name = id): WorkflowStep => ({
  id,
  projectId: 'p1',
  statusId,
  name,
  instructions: '',
  x: position * 100,
  y: 0,
  position,
  createdAt: 0,
});

export const arrow = (
  fromStepId: string,
  action: WorkflowAction,
  toStepId: string,
  more: Partial<WorkflowArrow> = {},
): WorkflowArrow => ({
  id: `${fromStepId}-${action}-${toStepId}`,
  projectId: 'p1',
  fromStepId,
  toStepId,
  action,
  condition: '',
  position: 0,
  ...more,
});

// To do, Write tests and Implement (both In progress), Need review, Reviewed, Done.
export const STEPS: WorkflowStep[] = [
  step('todo', 'todo', 0, 'To do'),
  step('tests', 'in_progress', 1, 'Write tests'),
  step('build', 'in_progress', 2, 'Implement'),
  step('review', 'in_review', 3, 'Need review'),
  step('reviewed', 'reviewed', 4, 'Reviewed'),
  step('done', 'done', 5, 'Done'),
];

export const ARROWS: WorkflowArrow[] = [
  arrow('todo', 'claim', 'tests', { position: 0 }),
  arrow('tests', 'submit', 'review', { condition: 'the tests pass', position: 1 }),
  arrow('review', 'approve', 'reviewed', { position: 2 }),
  arrow('review', 'request_changes', 'tests', { condition: 'a test is missing', position: 3 }),
  arrow('review', 'request_changes', 'build', { condition: 'When the code is wrong', position: 4 }),
];

export const GRAPH = { steps: STEPS, arrows: ARROWS };
